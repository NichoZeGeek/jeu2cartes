/* Simply Play Cards — calcul des coups des IA hors du fil principal (les animations restent fluides). */
importScripts('belote.js');
self.onmessage = function (e) { var d = e.data, a = null; try { a = BEL.aiAct(d.st, d.p, d.cfg); } catch (x) {} postMessage({ id: d.id, a: a }); };
