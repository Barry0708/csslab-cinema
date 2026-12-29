const isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
window.CSSLAB_API = isLocal
  ? "http://127.0.0.1:8787"
  : "https://csslab-cinema.csslab-cinema-barry0708.workers.dev";
