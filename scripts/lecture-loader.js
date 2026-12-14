// Device and network hints only affect buffering. All devices play the same files.
const connection = navigator.connection;
const saveData = !!connection && (connection.saveData || /2g|3g/.test(connection.effectiveType));
const compact = saveData || matchMedia('(pointer: coarse), (max-width: 700px), (max-width: 960px) and (max-height: 500px)').matches;

// The player and introductory slides work without the later animated figures.
// Keep the most recent slide/step if the reader navigates during the download.
const figuresURL = document.currentScript.dataset.figures;
let loading;
function loadFigures() {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = figuresURL;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  return loading;
}

function startLecture(boot) {
  if (location.search || (location.hash && location.hash !== '#1')) {
    // Deep links, print and audit need the complete figure registry at boot.
    loadFigures().then(boot, boot);
    return;
  }
  const anim = window.DeckAnim;
  const original = { ...anim };
  let latest, pending = false;
  function requestFigures() {
    if (pending) return;
    pending = true;
    loadFigures().then(() => {
      Object.assign(anim, original);
      if (latest) anim.sync(...latest);
      if (document.documentElement.classList.contains('deck-overview')) {
        if (original.warmAll) anim.warmAll();
        else anim.stillAll();
      }
    }, () => {
      loading = null;
      pending = false; // retry on navigation
    });
  }
  anim.sync = (...args) => {
    latest = args;
    const slide = args[0];
    if (slide.previousElementSibling) requestFigures();
    // The first four slides' figures are bundled with the player.
    if (slide.matches('section:nth-of-type(-n+4)')) original.sync(slide, args[1], args[2], [slide]);
  };
  anim.stillAll = requestFigures;
  if (original.warmAll) anim.warmAll = requestFigures;
  boot();
}
