/**
 * Script for welcome.html
 * Attaches event handlers externally to satisfy Chrome Extension Content Security Policy (CSP).
 */

document.addEventListener('DOMContentLoaded', () => {
  const btnStart = document.getElementById('btn-start');
  if (btnStart) {
    btnStart.addEventListener('click', () => {
      window.close();
    });
  }
});
