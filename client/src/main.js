import './style.css';

// ?gallery shows every imported model (docs/testing.md); anything else is the game.
if (new URLSearchParams(window.location.search).has('gallery')) {
  document.getElementById('loading')?.remove();
  import('./gallery.js').then(({ startGallery }) => startGallery(document.getElementById('world'), document.getElementById('title')));
} else {
  import('./game.js');
}
