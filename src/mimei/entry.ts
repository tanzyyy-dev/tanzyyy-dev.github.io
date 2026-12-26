// `?debug` is a place of its own: it opens without the museum, and without touching the graphics card.
const q = new URLSearchParams(location.search);
void (q.has('debug') && !q.has('scene') ? import('./debug/lab') : import('./main'));
