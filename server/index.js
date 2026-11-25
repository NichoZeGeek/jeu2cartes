'use strict';
const{createApp}=require('./app.js');const port=+process.env.PORT||8080;
createApp({dataDir:process.env.DATA_DIR}).server.listen(port,'0.0.0.0',()=>console.log('Cartes : http://localhost:'+port));
