'use strict';

const backButton = document.getElementById('back');
const forwardButton = document.getElementById('forward');
const status = document.getElementById('status');

for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => {
    window.stackline.navigate(button.dataset.action);
  });
}

window.stackline.onState((state) => {
  backButton.disabled = !state.canGoBack;
  forwardButton.disabled = !state.canGoForward;
  status.textContent = state.error || (state.loading ? `Loading ${state.hostname}` : state.hostname);
  status.classList.toggle('error', Boolean(state.error));
  status.title = state.error || state.hostname;
});
