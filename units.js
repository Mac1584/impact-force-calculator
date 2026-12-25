/* Unit conversion and conservative, local head-on collision description parsing.
   No network calls; all values are canonical kg, km/h, seconds, meters. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CollisionUnits = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DEFINITIONS = {
    mass: { kg:1, kgs:1, kilogram:1, kilograms:1, g:.001, gram:.001, grams:.001, lb:.45359237, lbs:.45359237, pound:.45359237, pounds:.45359237, oz:.028349523125, ounce:.028349523125, ounces:.028349523125, tonne:1000, tonnes:1000, 'metric ton':1000, 'metric tons':1000 },
    speed: { 'km/h':1, 'km/hr':1, kph:1, kmh:1, 'kilometers per hour':1, 'kilometres per hour':1, mph:1.609344, 'miles per hour':1.609344, 'mi/h':1.609344, 'm/s':3.6, 'meters per second':3.6, 'metres per second':3.6, 'ft/s':1.09728, 'feet per second':1.09728, knot:1.852, knots:1.852, kt:1.852, kts:1.852 },
    time: { s:1, sec:1, secs:1, second:1, seconds:1, ms:.001, msec:.001, millisecond:.001, milliseconds:.001, us:.000001, 'µs':.000001, 'μs':.000001, microsecond:.000001, microseconds:.000001 },
    distance: { m:1, meter:1, meters:1, metre:1, metres:1, cm:.01, centimeter:.01, centimeters:.01, centimetre:.01, centimetres:.01, mm:.001, millimeter:.001, millimeters:.001, millimetre:.001, millimetres:.001, in:.0254, inch:.0254, inches:.0254, ft:.3048, foot:.3048, feet:.3048 },
    ratio: { '%':.01 }
  };
  const KIND = {massA:'mass',massB:'mass',speedA:'speed',speedB:'speed',duration:'time',deformation:'distance',restitution:'ratio'};
  const LIMITS = {massA:[.001,1e9],massB:[.001,1e9],speedA:[0,1e6],speedB:[0,1e6],duration:[.000001,1e6],deformation:[.000001,1e6],restitution:[0,1]};
  const CANONICAL = {mass:'kg',speed:'km/h',time:'s',distance:'m',ratio:''};
  const NUM = '[+-]?(?:(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
  const normalize = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g,' ').replaceAll('−','-').replace(/\s*\/\s*/g,'/');
  const escRE = s => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const alternatives = kind => Object.keys(DEFINITIONS[kind]).sort((a,b)=>b.length-a.length).map(escRE).join('|');
  function parseMeasurement(raw, key) {
    const kind=KIND[key]; if (!kind) return NaN;
    const s=normalize(raw);
    const match=s.match(new RegExp('^('+NUM+')\\s*(?:('+alternatives(kind)+'))?$','i'));
    if(!match)return NaN;
    const numeric=Number(match[1].replaceAll(',',''));
    const unit=match[2];
    const value=numeric*(unit?DEFINITIONS[kind][unit]:1);
    return Number.isFinite(value)?value:NaN;
  }
  const inRange=(value,key)=>Number.isFinite(value)&&value>=LIMITS[key][0]&&value<=LIMITS[key][1];
  const unitText=key=>CANONICAL[KIND[key]];
  function findMeasurements(text, kind) {
    const units=alternatives(kind);
    // A shared suffix such as "1,000 and 1,200 pounds" provides two values.
    const re=new RegExp('(?<![\\w.,+-])('+NUM+')(?:\\s*(?:,|and|&)\\s*('+NUM+'))?\\s*('+units+')(?![\\w/])','gi');
    const found=[];
    for(const match of text.matchAll(re)){
      // "m" in "m/s" is excluded by the following slash boundary.
      const unit=match[3];
      found.push({raw:match[1]+' '+unit,index:match.index,end:match.index+match[0].length});
      if(match[2])found.push({raw:match[2]+' '+unit,index:match.index,end:match.index+match[0].length});
    }
    return found;
  }
  function parseDescription(raw) {
    const text=normalize(raw);
    if(!text)return {ok:false,error:'Enter a collision description with two masses and two approach speeds.'};
    if(/\b(same direction|away from|rear[- ]end|overtak|side[- ]on|perpendicular)\b/.test(text))return {ok:false,error:'This calculator only models a head-on collision. Describe two speeds toward each other.'};
    const masses=findMeasurements(text,'mass'), speeds=findMeasurements(text,'speed');
    
    const paired=(list,kind)=>{
      if(list.length===2)return list;
      if(list.length===1){
        const m=list[0],before=text.slice(Math.max(0,m.index-70),m.index),after=text.slice(m.end);
        const directAfter=/^\s*(?:each|apiece|for both)\b/.test(after);
        const directBefore=kind==='mass'
          ? /\b(?:each|both)(?:\s+(?:camels?|objects?|vehicles?))?\s+(?:weigh(?:s|ing)?|mass(?:es)?(?: of)?|weigh(?:s|ing)? in at)\s*$/.test(before)
          : /\b(?:each|both)(?:\s+(?:camels?|objects?|vehicles?))?\s*(?:(?:travel(?:s|ing|ling)?|mov(?:e|es|ing)|approach(?:es|ing)?|go(?:es|ing)?)\s*)?(?:at\s*)?$/.test(before);
        if(directAfter||directBefore)return [m,m];
      }
      return null;
    };
    const massPair=paired(masses,'mass'),speedPair=paired(speeds,'speed');
    if(!massPair||!speedPair)return {ok:false,error:'I need two unambiguous masses and two speeds with units. Use “each” or “both” for a shared value, or enter the fields manually.'};
    // When A/B are explicitly named, require A before B so order is never silently reversed.
    const namedA=text.search(/\b(?:camel|object|vehicle)\s+a\b/),namedB=text.search(/\b(?:camel|object|vehicle)\s+b\b/);
    if(namedA>=0&&namedB>=0&&(namedB<namedA || (masses.length===2 && !(masses[0].index<namedB && masses[1].index>=namedB)) || (speeds.length===2 && !(speeds[0].index<namedB && speeds[1].index>=namedB))))return {ok:false,error:'Please describe Camel A’s mass and speed first, then Camel B’s mass and speed, or fill the fields manually.'};
    const values={massA:massPair[0].raw,massB:massPair[1].raw,speedA:speedPair[0].raw,speedB:speedPair[1].raw};
    const times=findMeasurements(text,'time'),distances=findMeasurements(text,'distance');
    // Only interpret optional conditions when the sentence labels their physical meaning.
    // A starting distance or travel time is not a collision condition.
    function labelled(list,pattern) {
      return list.filter(m=>pattern.test(text.slice(Math.max(0,m.index-55),m.index)));
    }
    const duration=labelled(times,/\b(?:impact duration|contact (?:duration|time)|collision duration|impact time|contact lasts?|impact lasts?)\s*(?:of|is|was|=|:|for|about|approximately)?\s*$/);
    const deformation=labelled(distances,/\b(?:total compression|combined compression|compression(?: distance)?|deformation(?: distance)?)\s*(?:of|is|was|=|:|about|approximately)?\s*$/);
    const rest=[...text.matchAll(new RegExp('\\brestitution\\s*(?:of|is|=|:)?\\s*('+NUM+')\\s*(%)?','gi'))];
    if(duration.length>1||deformation.length>1||rest.length>1)return {ok:false,error:'More than one value was found for a collision condition. Please specify one value for each.'};
    if(duration.length===1)values.duration=duration[0].raw;
    if(deformation.length===1)values.deformation=deformation[0].raw;
    if(rest.length===1)values.restitution=rest[0][1]+(rest[0][2]?'%':'');
    for(const [key,value] of Object.entries(values))if(!inRange(parseMeasurement(value,key),key))return {ok:false,error:'A value is outside the supported range. Check the units and numbers, or enter the fields manually.'};
    return {ok:true,values,unspecified:['duration','deformation','restitution'].filter(key=>!(key in values))};
  }
  return {parseMeasurement,parseDescription,inRange,unitText,LIMITS};
});
