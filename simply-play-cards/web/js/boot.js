/* style choisi appliqué avant le premier affichage (pas de flash) */
try { var k = localStorage.getItem('spc.skin'); if (k && k !== 'simple') document.documentElement.dataset.skin = k; } catch (e) {}
