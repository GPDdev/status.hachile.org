// A decorative field of dots. The separate history bars show measured results.
const canvas = document.getElementById('signal-wave');
const context = canvas.getContext('2d');
function drawWave() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!context || !width || !height) return;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.scale(ratio, ratio);

  const colors = context.createLinearGradient(0, 0, width, 0);
  colors.addColorStop(0, '#3266fc');
  colors.addColorStop(.42, '#4188ff');
  colors.addColorStop(.72, '#45e8f8');
  colors.addColorStop(1, '#5393ff');
  context.fillStyle = colors;
  for (let row = 0; row <= 50; row++) {
    const y = row / 50;
    context.globalAlpha = .18 + .75 * Math.pow(Math.sin(y * Math.PI), 1.6);
    context.beginPath();
    for (let step = 0; step <= 165; step++) {
      const x = step / 165;
      const phase = x * 7.1 + y * 2.4;
      const center = .57 + .22 * Math.sin(phase - .2) + .19 * Math.sin(phase * 1.62 - y * 5.2 + .55);
      const px = width * x;
      const py = height * (center + (y - .5) * .69);
      const radius = .72 + .72 * Math.sin(y * Math.PI);
      context.moveTo(px + radius, py);
      context.arc(px, py, radius, 0, 2 * Math.PI);
    }
    context.fill();
  }
}
new ResizeObserver(drawWave).observe(canvas);
