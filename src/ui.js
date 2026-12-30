// The slime picker and the sound button.
export function buildUI({ picker, sound, slimes, current, soundOn, onPick, onSound }) {
  const buttons = slimes.map((slime) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick';
    b.dataset.look = slime.dough ? 'dough' : slime.cake ? 'cake' : slime.rainbow?.length === 6 ? 'rainbow' : slime.metal > 0.5 ? 'metal' : slime.clarity > 0.5 ? 'clear' : 'plain';
    if (slime.rainbow?.length === 6) {
      slime.rainbow.forEach((c, i) => b.style.setProperty(`--r${i}`, c));
    }
    if (slime.cake) {
      b.style.setProperty('--f0', slime.cake.frosting);
      b.style.setProperty('--f1', slime.cake.jam);
    }
    if (slime.beads?.enabled) {
      b.dataset.beads = '';
      b.style.setProperty('--bead', slime.beads.color);
    }
    b.setAttribute('aria-label', slime.name);
    b.style.setProperty('--a', slime.color);
    b.style.setProperty('--b', slime.color2);
    b.addEventListener('click', () => { select(slime.id); onPick(slime.id); });
    picker.append(b);
    return [slime.id, b];
  });
  function select(id) {
    for (const [key, b] of buttons) b.setAttribute('aria-pressed', String(key === id));
  }
  function showSound(on) {
    sound.setAttribute('aria-pressed', String(on));
    sound.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
  }
  sound.addEventListener('click', () => {
    soundOn = !soundOn;
    showSound(soundOn);
    onSound(soundOn);
  });
  select(current);
  showSound(soundOn);
}
