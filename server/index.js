const { createApp } = require('./app');

// 4747: puerto propio de CocoEnglish (el 3000 suele estar ocupado por otros proyectos).
// Se puede cambiar con la variable de entorno PORT.
const PORT = process.env.PORT || 4747;
// PROGRESS_FILE permite usar otro archivo de progreso (p. ej. para pruebas).
const options = process.env.PROGRESS_FILE ? { progressFile: process.env.PROGRESS_FILE } : {};

// Sin callback en listen(): en Express 5 ese callback también se llama cuando hay error.
const server = createApp(options).listen(PORT);

server.on('listening', () => {
  console.log(`CocoEnglish listo en http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nEl puerto ${PORT} ya está en uso.`);
    console.error(`Si CocoEnglish ya está abierto, entra a http://localhost:${PORT}`);
    console.error('Si es otro programa, usa otro puerto, por ejemplo:  set PORT=4848 && npm start\n');
    process.exit(1);
  }
  throw err;
});
