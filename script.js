(() => {
  'use strict';

  const KMH_TO_MS = 1 / 3.6;
  const STANDARD_GRAVITY = 9.80665;
  const N_PER_LBF = 4.4482216152605;
  const units = window.CollisionUnits;
  const conditionKeys=['duration','deformation','restitution'];
  const setOrigin=(key,text)=>{const el=document.getElementById(key+'-origin');if(el)el.textContent=text;};
  const fields = Object.fromEntries([...document.querySelectorAll('input[name]')].map(input => [input.name, input]));
  // HTML's value attributes are the single source of truth for the starting scenario.
  const defaults = Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.defaultValue]));
  const validationMessages = {
    massA: 'Camel A mass must be greater than zero.', massB: 'Camel B mass must be greater than zero.',
    speedA: 'Camel A speed cannot be negative.', speedB: 'Camel B speed cannot be negative.',
    restitution: 'Restitution must be between 0 and 1.',
    duration: 'Impact duration must be greater than zero.', deformation: 'Total compression must be greater than zero.'
  };
  const outputs = Object.fromEntries(['force-duration', 'force-lbf', 'weight-equivalent', 'closing-speed', 'closing-mph', 'force-distance', 'compression-lbf', 'net-velocity', 'impulse', 'initial-energy', 'final-energy', 'energy-lost'].map(id => [id, document.getElementById(id)]));
  const error = document.getElementById('form-error');
  const copyStatus = document.getElementById('copy-status');
  let current = null;
  let activeEditingKey = null;

  function format(value, maximumFractionDigits = 1) {
    if (!Number.isFinite(value)) return '—';
    if (Math.abs(value) >= 1e9) return value.toExponential(2);
    return new Intl.NumberFormat('en-US', { maximumFractionDigits }).format(value);
  }

  function formatSigned(value, digits = 3) {
    if (Math.abs(value) < 0.0005) return '0';
    return `${value > 0 ? '+' : ''}${format(value, digits)}`;
  }

  function validate(values) {
    for(const key of Object.keys(fields)){
      if(!units.inRange(values[key],key)){
        const [min,max]=units.LIMITS[key];
        return {key,message:Number.isFinite(values[key])?validationMessages[key]+ ' Allowed range: '+min+'–'+max+' '+units.unitText(key)+'.':'Check the number and supported units for '+fields[key].labels[0].textContent.trim()+'.'};
      }
    }
    return null;
  }

  function readValues() {
    return Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, units.parseMeasurement(input.value,key)]));
  }

  function calculate(v) {
    // Right is positive: A approaches from the left, B from the right.
    const uA = v.speedA * KMH_TO_MS;
    const uB = -v.speedB * KMH_TO_MS;
    const closing = uA - uB;
    // Momentum conservation and restitution give J = μ(1 + e)(uA - uB).
    const reducedMass = v.massA * v.massB / (v.massA + v.massB);
    const impulse = reducedMass * (1 + v.restitution) * closing;
    const finalA = uA - impulse / v.massA;
    const finalB = uB + impulse / v.massB;
    // The system's center-of-mass velocity is the one signed net velocity.
    const netFinalVelocity = (v.massA * finalA + v.massB * finalB) / (v.massA + v.massB);
    const initialEnergy = 0.5 * v.massA * uA ** 2 + 0.5 * v.massB * uB ** 2;
    const finalEnergy = 0.5 * v.massA * finalA ** 2 + 0.5 * v.massB * finalB ** 2;
    // Distance estimates average force during compression, before any rebound.
    const relativeEnergy = 0.5 * reducedMass * closing ** 2;
    return {
      closingKmh: v.speedA + v.speedB, netFinalKmh: netFinalVelocity / KMH_TO_MS,
      impulse, initialEnergy, finalEnergy, energyLost: Math.max(0, initialEnergy - finalEnergy),
      forceDuration: impulse / v.duration, forceDistance: relativeEnergy / v.deformation
    };
  }

  function netDirection(value) {
    if (Math.abs(value) < 0.0005) return 'Zero: no net motion from the impact point.';
    return value > 0 ? 'Positive: net motion toward Camel B.' : 'Negative: net motion toward Camel A.';
  }

  function render() {
    const values = readValues();
    const problem = validate(values);
    for (const [key, input] of Object.entries(fields)) {
      const valid=units.inRange(values[key],key);
      const showError=!valid && activeEditingKey!==key;
      input.setAttribute('aria-invalid',String(showError));
      const el=document.getElementById(key+'-conversion');
      if(el)el.textContent=valid?'= '+format(values[key],6)+(key==='restitution'?' (0–1)':' '+units.unitText(key)):showError?'Check number / unit':'Enter a complete measurement';
    }
    if(units.inRange(values.restitution,'restitution'))document.getElementById('restitution-slider').value=values.restitution;
    const message=problem && problem.key!==activeEditingKey?problem.message:'';
    if(error.textContent!==message)error.textContent=message;
    if (problem) {
      current = null;
      for (const output of Object.values(outputs)) output.textContent = '—';
      copyStatus.textContent = '';
      document.getElementById('benchmark-caption').textContent='Enter valid values';
      document.getElementById('force-meter').value=0;
      document.getElementById('visual-a').textContent='—';
      document.getElementById('visual-b').textContent='—';
      document.getElementById('net-direction').textContent='Enter valid values.';
      document.getElementById('copy-summary').disabled=true;
      return;
    }
    const result = calculate(values);
    current = { values, result };
    document.getElementById('copy-summary').disabled=false;
    outputs['force-duration'].textContent = format(result.forceDuration, 0);
    outputs['force-lbf'].textContent = format(result.forceDuration/N_PER_LBF,0);
    outputs['compression-lbf'].textContent = format(result.forceDistance/N_PER_LBF,0);
    outputs['closing-mph'].textContent = format(result.closingKmh/1.609344,2);
    const tonnes=result.forceDuration/(1000*STANDARD_GRAVITY);
    const maxTonnes=[1,5,10].find(n=>n>=tonnes) ?? Math.pow(10,Math.ceil(Math.log10(tonnes)));
    const meter=document.getElementById('force-meter');
    meter.max=maxTonnes*1000*STANDARD_GRAVITY;meter.value=result.forceDuration;
    meter.setAttribute('aria-valuetext',format(result.forceDuration,0)+' N out of '+format(meter.max,0)+' N');
    document.getElementById('benchmark-caption').textContent=format(tonnes,2)+' t equivalent';
    document.getElementById('benchmark-max').textContent=format(meter.max,0)+' N ('+format(maxTonnes,0)+' t weight)';
    outputs['weight-equivalent'].textContent = format(result.forceDuration / (1000 * STANDARD_GRAVITY), 2);
    outputs['closing-speed'].textContent = format(result.closingKmh);
    outputs['force-distance'].textContent = format(result.forceDistance, 0);
    outputs['net-velocity'].textContent = formatSigned(result.netFinalKmh);
    outputs.impulse.textContent = format(result.impulse, 0);
    outputs['initial-energy'].textContent = format(result.initialEnergy, 0);
    outputs['final-energy'].textContent = format(result.finalEnergy, 0);
    outputs['energy-lost'].textContent = format(result.energyLost, 0);
    document.getElementById('net-direction').textContent = netDirection(result.netFinalKmh);
    document.getElementById('visual-a').textContent = `${format(values.speedA/1.609344,2)} mph · ${format(values.speedA,2)} km/h →`;
    document.getElementById('visual-b').textContent = `← ${format(values.speedB/1.609344,2)} mph · ${format(values.speedB,2)} km/h`;
    copyStatus.textContent = '';
  }

  function summary() {
    const { values: v, result: r } = current;
    const lines = [
      "Pat's Impact Force Calculator — head-on collision estimate",
      `Camel A: ${format(v.massA)} kg at ${format(v.speedA)} km/h toward impact; Camel B: ${format(v.massB)} kg at ${format(v.speedB)} km/h toward impact.`,
      `Restitution: ${v.restitution}; contact time: ${v.duration} s; combined compression: ${v.deformation} m.`,
      `Closing speed: ${format(r.closingKmh)} km/h. Net final velocity of the center of mass: ${formatSigned(r.netFinalKmh)} km/h (negative toward A, positive toward B; zero at the impact point).`,
      `Impulse on each: ${format(r.impulse, 0)} N·s. Initial kinetic energy: ${format(r.initialEnergy, 0)} J; final: ${format(r.finalEnergy, 0)} J; dissipated: ${format(r.energyLost, 0)} J.`,
      `Average contact force from time: ${format(r.forceDuration, 0)} N (${format(r.forceDuration/N_PER_LBF,0)} lbf). Compression-phase force estimate from distance: ${format(r.forceDistance, 0)} N (${format(r.forceDistance/N_PER_LBF,0)} lbf). Peak force is unknown.`,
      `For scale, the average contact force matches the weight of about ${format(r.forceDuration / (1000 * STANDARD_GRAVITY), 2)} metric tonnes at standard Earth gravity; this is only a force-magnitude comparison.`,
      'Educational one-dimensional model only; not for injury, equipment, or safety decisions. Consult a professional engineer.'
    ];
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      const link = new URL(location.href);
      link.hash = '';
      link.search = new URLSearchParams(Object.entries(v).map(([key, value]) => [key, String(value)])).toString();
      lines.push(`Explore these inputs: ${link.href}`);
    }
    return lines.join('\n');
  }

  async function copySummary() {
    if (!current) { copyStatus.textContent = 'Enter valid values first.'; return; }
    try {
      await navigator.clipboard.writeText(summary());
      copyStatus.textContent = 'Summary copied to clipboard.';
    } catch (_) {
      copyStatus.textContent = 'Clipboard unavailable. Select and copy the results on this page.';
    }
  }

  const params = new URLSearchParams(location.search);
  if (Object.keys(defaults).every(key => params.has(key))) {
    for (const key of Object.keys(defaults)) {fields[key].value = params.get(key);setOrigin(key,'Shared input');}
  }
  const status=document.getElementById('parse-status');
  const description=document.getElementById('collision-description');
  const example='Two camels weighing 1,000 and 1,200 pounds, each traveling at 12 mph toward one another.';
  function setStatus(msg,kind=''){status.textContent=msg;status.dataset.state=kind;}
  for(const [key,input] of Object.entries(fields)){
    input.addEventListener('input',()=>{activeEditingKey=key;setOrigin(key,'User entered');if(status.textContent!=='Fields edited manually.')setStatus('Fields edited manually.');render();});
    input.addEventListener('blur',()=>{activeEditingKey=null;render();});
  }
  document.getElementById('restitution-slider').addEventListener('input',event=>{
    fields.restitution.value=event.target.value;setOrigin('restitution','User entered');setStatus('Fields edited manually.');render();
  });
  description.addEventListener('input',()=>setStatus('Select Fill fields to interpret this description.'));
  document.getElementById('example-button').addEventListener('click',()=>{description.value=example;setStatus('Example loaded. Select Fill fields to apply it.');description.focus();});
  document.getElementById('description-form').addEventListener('submit',event=>{
    event.preventDefault();
    activeEditingKey=null;
    const parsed=units.parseDescription(description.value);
    if(!parsed.ok){setStatus(parsed.error,'error');return;}
    for(const [key,value] of Object.entries(parsed.values)){fields[key].value=value;setOrigin(key,'From description');}
    const unchanged=parsed.unspecified.length?' Unspecified conditions retained; review their values.':' All collision conditions supplied.';
    setStatus(Object.keys(parsed.values).length+' values filled. Review the fields below.'+unchanged,'success');
    render();
  });
  document.getElementById('reset-button').addEventListener('click', () => {
    for (const [key, value] of Object.entries(defaults)) {fields[key].value = value;setOrigin(key,'Default');}
    description.value='';setStatus('Defaults restored.');render();
  });
  document.getElementById('copy-summary').addEventListener('click', copySummary);
  render();

  if (document.modelContext?.registerTool) {
    try {
      Promise.resolve(document.modelContext.registerTool({
        name: 'configure_collision',
        title: 'Configure collision',
        description: 'Set the seven collision inputs and update the visible results.',
        inputSchema: {
          type: 'object',
          properties: Object.fromEntries(Object.keys(defaults).map(key => [key, { type: 'number' }])),
          required: Object.keys(defaults), additionalProperties: false
        },
        annotations: { readOnlyHint: false, untrustedContentHint: false },
        execute(input) {
          if (!input || typeof input !== 'object' || Object.keys(defaults).some(key => typeof input[key] !== 'number' || !Number.isFinite(input[key]))) throw new Error('All seven inputs must be finite numbers.');
          const previous = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
          for (const key of Object.keys(defaults)) fields[key].value = input[key];
          const problem = validate(readValues());
          if (problem) {
            for (const key of Object.keys(defaults)) fields[key].value = previous[key];
            throw new Error(problem.message);
          }
          for(const key of conditionKeys)setOrigin(key,'User entered');setStatus('Fields configured.');render();
          return { closingSpeedKmh: current.result.closingKmh, netFinalVelocityKmh: current.result.netFinalKmh, averageContactForceN: current.result.forceDuration, compressionEstimateN: current.result.forceDistance };
        }
      })).catch(() => {});
    } catch (_) { /* The calculator still works in browsers without WebMCP. */ }
  }
})();
