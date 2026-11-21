const preview = document.querySelector('#preview');
const status = document.querySelector('#status');
const details = document.querySelector('#details');
const open = document.querySelector('#open');
let selectedPoint;
let busy = false;

window.configurePreview = (configuration) => {
  preview.src = configuration.image;
  selectedPoint = configuration.initialPoint;
  open.disabled = false;
  document.querySelector('#context').textContent = configuration.context;
  document.querySelector('#binding').textContent = configuration.binding + ' · Captured frame';
};

function coordinates(event) {
  const bounds = preview.getBoundingClientRect();
  return {
    x:
      ((event.clientX - bounds.left - preview.clientLeft) / preview.clientWidth) *
      preview.naturalWidth,
    y:
      ((event.clientY - bounds.top - preview.clientTop) / preview.clientHeight) *
      preview.naturalHeight,
  };
}

async function inspect(input) {
  if (!selectedPoint || busy) return;
  busy = true;
  open.disabled = true;
  status.textContent = 'Inspecting the paired runtime…';
  try {
    const result = await window.inspectSource({ input, point: selectedPoint });
    if (!result) {
      status.textContent = 'The input does not match a source shortcut.';
      return;
    }
    status.textContent = result.opened ? 'Editor command completed.' : 'Element selected.';
    details.textContent = result.description;
    document.querySelector('#binding').textContent = result.binding + ' · Captured frame';
    open.disabled = false;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
  }
}

function shortcutInput(event, kind) {
  return {
    kind,
    button: event.button,
    code: event.code,
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
  };
}

preview.addEventListener('mousedown', (event) => {
  event.preventDefault();
  preview.focus();
  selectedPoint = coordinates(event);
  void inspect(shortcutInput(event, 'mouse'));
});
preview.addEventListener('keydown', (event) => {
  if (event.repeat || event.isComposing) return;
  if (['Meta', 'Alt', 'Control', 'Shift', 'Tab', 'Escape'].includes(event.key)) return;
  event.preventDefault();
  void inspect(shortcutInput(event, 'keyboard'));
});
preview.addEventListener('contextmenu', (event) => event.preventDefault());
open.addEventListener('click', () => {
  void inspect({ kind: 'action' });
});
