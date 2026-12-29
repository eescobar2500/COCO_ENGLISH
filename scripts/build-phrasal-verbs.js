#!/usr/bin/env node
/**
 * Genera content/manual/phrasal-verbs.json (palabra + oración con hueco por cada phrasal verb).
 * Selección: phrasal verbs de alta frecuencia (listas de Liu 2011 / PHaVE de Garnier & Schmitt 2015)
 * priorizando los de nivel A1–A2. Para agregar más, suma una fila a PHRASAL_VERBS y ejecuta:
 *   node scripts/build-phrasal-verbs.js && npm run import
 *
 * Fila: [inglés, español, ejemplo EN, ejemplo ES, hueco EN, hueco ES]
 * El hueco debe aparecer tal cual en su oración. El texto entre paréntesis del español es una pista
 * (se muestra, pero no hace falta escribirlo).
 */
const fs = require('node:fs');
const path = require('node:path');

const PHRASAL_VERBS = [
  // --- Rutina diaria ---
  ['Get up', 'Levantarse (de la cama)', 'I get up at six every day.', 'Me levanto a las seis todos los días.', 'get up', 'Me levanto'],
  ['Wake up', 'Despertarse', 'I wake up early on Mondays.', 'Me despierto temprano los lunes.', 'wake up', 'Me despierto'],
  ['Lie down', 'Acostarse', 'I lie down when I feel under the weather.', 'Me acuesto cuando me siento mal.', 'lie down', 'Me acuesto'],
  ['Put on', 'Ponerse (ropa)', 'I put on my jacket because it is cold.', 'Me pongo la chaqueta porque hace frío.', 'put on', 'Me pongo'],
  ['Take off', 'Quitarse (ropa) / despegar', 'The plane takes off at noon.', 'El avión despega al mediodía.', 'takes off', 'despega'],
  ['Try on', 'Probarse (ropa)', 'Can I try on this shirt?', '¿Puedo probarme esta camisa?', 'try on', 'probarme'],
  ['Dress up', 'Arreglarse / disfrazarse', 'We dress up for the party.', 'Nos arreglamos para la fiesta.', 'dress up', 'Nos arreglamos'],
  ['Clean up', 'Limpiar / ordenar', 'Clean up your room, please.', 'Limpia tu cuarto, por favor.', 'Clean up', 'Limpia'],
  ['Throw away', 'Tirar (a la basura)', 'I throw away the old papers.', 'Tiro los papeles viejos.', 'throw away', 'Tiro'],
  ['Eat out', 'Comer fuera', 'We eat out on Sundays.', 'Comemos fuera los domingos.', 'eat out', 'Comemos fuera'],
  ['Work out', 'Hacer ejercicio', 'I work out at the gym three times a week.', 'Hago ejercicio en el gimnasio tres veces por semana.', 'work out', 'Hago ejercicio'],
  ['Hurry up', 'Apurarse / darse prisa', 'Hurry up, we are late!', '¡Apúrate, vamos tarde!', 'Hurry up', 'Apúrate'],

  // --- Movimiento y lugares ---
  ['Come back', 'Volver (venir de regreso)', 'I come back home at seven.', 'Vuelvo a casa a las siete.', 'come back', 'Vuelvo'],
  ['Go back', 'Regresar (ir de regreso)', 'I want to go back to Japan.', 'Quiero regresar a Japón.', 'go back', 'regresar'],
  ['Get back', 'Estar de vuelta (de un viaje)', 'When do you get back from your trip?', '¿Cuándo estás de vuelta de tu viaje?', 'get back', 'estás de vuelta'],
  ['Go out', 'Salir (a divertirse)', 'We go out on Friday nights.', 'Salimos los viernes por la noche.', 'go out', 'Salimos'],
  ['Sit down', 'Sentarse', 'Please sit down.', 'Por favor, siéntate.', 'sit down', 'siéntate'],
  ['Stand up', 'Ponerse de pie', 'Stand up, please.', 'Ponte de pie, por favor.', 'Stand up', 'Ponte de pie'],
  ['Turn around', 'Darse la vuelta', 'Turn around and look at me.', 'Date la vuelta y mírame.', 'Turn around', 'Date la vuelta'],
  ['Get on', 'Subirse (al bus o tren)', 'I get on the bus at eight.', 'Me subo al autobús a las ocho.', 'get on', 'Me subo'],
  ['Get off', 'Bajarse (del bus o tren)', 'I get off the bus near my office.', 'Me bajo del autobús cerca de mi oficina.', 'get off', 'Me bajo'],
  ['Get in', 'Subirse (al carro)', 'Get in the car, please.', 'Súbete al carro, por favor.', 'Get in', 'Súbete'],
  ['Get out', 'Bajarse (del carro) / salir', 'Get out of the car slowly.', 'Bájate del carro despacio.', 'Get out', 'Bájate'],
  ['Go up', 'Subir (aumentar)', 'Prices go up every year.', 'Los precios suben cada año.', 'go up', 'suben'],
  ['Go down', 'Bajar (disminuir)', 'The temperature goes down at night.', 'La temperatura baja en la noche.', 'goes down', 'baja'],
  ['Slow down', 'Ir más despacio', 'Slow down, you are driving too fast.', 'Ve más despacio, estás manejando muy rápido.', 'Slow down', 'Ve más despacio'],
  ['Drop off', 'Dejar (a alguien en un lugar)', 'I drop off my son at school.', 'Dejo a mi hijo en la escuela.', 'drop off', 'Dejo'],
  ['Check in', 'Registrarse (hotel o aeropuerto)', 'We check in at the hotel at three.', 'Nos registramos en el hotel a las tres.', 'check in', 'Nos registramos'],
  ['Check out', 'Dejar el hotel', 'We check out of the hotel at noon.', 'Dejamos el hotel al mediodía.', 'check out', 'Dejamos'],

  // --- Aparatos y tecnología ---
  ['Turn on', 'Encender', 'Turn on the TV, please.', 'Enciende la televisión, por favor.', 'Turn on', 'Enciende'],
  ['Turn off', 'Apagar', 'Turn off the lights, please.', 'Apaga las luces, por favor.', 'Turn off', 'Apaga'],
  ['Turn up', 'Subir (el volumen)', 'Turn up the music, please.', 'Sube la música, por favor.', 'Turn up', 'Sube'],
  ['Turn down', 'Bajar (el volumen) / rechazar', 'Turn down the TV, please.', 'Baja la televisión, por favor.', 'Turn down', 'Baja'],
  ['Shut down', 'Apagar (la computadora) / cerrar', 'Shut down the computer before you leave.', 'Apaga la computadora antes de irte.', 'Shut down', 'Apaga'],
  ['Log in', 'Iniciar sesión', 'I log in to my account every morning.', 'Inicio sesión en mi cuenta cada mañana.', 'log in', 'Inicio sesión'],
  ['Sign up', 'Inscribirse', 'I want to sign up for a gym.', 'Quiero inscribirme en un gimnasio.', 'sign up', 'inscribirme'],
  ['Set up', 'Instalar / organizar', 'We set up the computer in the office.', 'Instalamos la computadora en la oficina.', 'set up', 'Instalamos'],
  ['Break down', 'Descomponerse / averiarse', 'My car breaks down a lot.', 'Mi carro se descompone mucho.', 'breaks down', 'se descompone'],

  // --- Personas y emociones ---
  ['Grow up', 'Crecer (hacerse adulto)', 'I grew up in a small town.', 'Crecí en un pueblo pequeño.', 'grew up', 'Crecí'],
  ['Look after', 'Cuidar (a alguien)', 'I look after my little sister.', 'Cuido a mi hermana pequeña.', 'look after', 'Cuido'],
  ['Get along with', 'Llevarse bien con', 'I get along with my coworkers.', 'Me llevo bien con mis compañeros de trabajo.', 'get along with', 'Me llevo bien con'],
  ['Hang out', 'Pasar el rato', 'I hang out with my friends on weekends.', 'Paso el rato con mis amigos los fines de semana.', 'hang out', 'Paso el rato'],
  ['Calm down', 'Calmarse', 'Calm down, everything is OK.', 'Cálmate, todo está bien.', 'Calm down', 'Cálmate'],
  ['Cheer up', 'Animarse', 'Cheer up! Tomorrow is a new day.', '¡Anímate! Mañana es un nuevo día.', 'Cheer up', 'Anímate'],
  ['Show up', 'Aparecer / llegar', "He didn't show up to the party.", 'Él no apareció en la fiesta.', 'show up', 'apareció'],
  ['Run into', 'Encontrarse con (por casualidad)', 'I ran into my teacher at the mall.', 'Me encontré con mi profesora en el centro comercial.', 'ran into', 'Me encontré con'],
  ['Make fun of', 'Burlarse de', "Don't make fun of your classmates.", 'No te burles de tus compañeros.', 'make fun of', 'te burles de'],
  ['Crack up', 'Hacer reír mucho (a alguien)', 'That meme cracks me up.', 'Ese meme me hace reír mucho.', 'cracks me up', 'me hace reír mucho'],
  ['Bring out', 'Sacar / resaltar', 'This color brings out your eyes.', 'Este color resalta tus ojos.', 'brings out', 'resalta'],

  // --- Pensar, hablar y hacer ---
  ['Go on', 'Continuar / seguir', 'Please go on with your story.', 'Por favor, continúa con tu historia.', 'go on', 'continúa'],
  ['Go ahead', 'Adelante (hazlo)', 'Go ahead, ask your question.', 'Adelante, haz tu pregunta.', 'Go ahead', 'Adelante'],
  ['Come on', '¡Vamos! (para animar)', 'Come on, you can do it!', '¡Vamos, tú puedes!', 'Come on', 'Vamos'],
  ['Hold on', 'Esperar (un momento)', "Hold on, I'm coming.", 'Espera, ya voy.', 'Hold on', 'Espera'],
  ['Look up', 'Buscar (información)', 'I look up new words in the dictionary.', 'Busco palabras nuevas en el diccionario.', 'look up', 'Busco'],
  ['Figure out', 'Entender / descifrar', "I can't figure out this problem.", 'No puedo entender este problema.', 'figure out', 'entender'],
  ['Point out', 'Señalar', 'The teacher points out my mistakes.', 'La profesora señala mis errores.', 'points out', 'señala'],
  ['Make up', 'Inventar (una historia)', 'He makes up stories for his kids.', 'Él inventa historias para sus hijos.', 'makes up', 'inventa'],
  ['Come up with', 'Idear / ocurrírsele (algo)', 'She comes up with great ideas.', 'A ella se le ocurren grandes ideas.', 'comes up with', 'se le ocurren'],
  ['Carry out', 'Llevar a cabo / realizar', 'The doctors carry out the surgery.', 'Los médicos realizan la cirugía.', 'carry out', 'realizan'],
  ['End up', 'Terminar (acabar en)', 'We always end up at the same restaurant.', 'Siempre terminamos en el mismo restaurante.', 'end up', 'terminamos'],
  ['Fill out', 'Llenar (un formulario)', 'Please fill out this form.', 'Por favor, llena este formulario.', 'fill out', 'llena'],
  ['Call back', 'Devolver la llamada', 'Please call back tomorrow.', 'Por favor, devuelve la llamada mañana.', 'call back', 'devuelve la llamada'],
  ['Give back', 'Devolver (algo)', 'Please give back my pen.', 'Por favor, devuélveme mi pluma.', 'give back', 'devuélveme'],
  ['Catch up', 'Ponerse al día', 'I need to catch up on my homework.', 'Necesito ponerme al día con mi tarea.', 'catch up', 'ponerme al día'],
  ['Put off', 'Posponer', "Don't put off your homework.", 'No pospongas tu tarea.', 'put off', 'pospongas'],
  ['Run out of', 'Quedarse sin', 'We run out of milk every week.', 'Nos quedamos sin leche cada semana.', 'run out of', 'Nos quedamos sin'],
  ['Cut down on', 'Reducir (el consumo de)', 'I want to cut down on sugar.', 'Quiero reducir el azúcar.', 'cut down on', 'reducir'],
  ['Look forward to', 'Esperar con ganas', 'I look forward to my vacation.', 'Espero con ganas mis vacaciones.', 'look forward to', 'Espero con ganas'],
  ['Take over', 'Encargarse de / tomar el control', 'My brother takes over the business.', 'Mi hermano se encarga del negocio.', 'takes over', 'se encarga'],
];

const SOURCE = 'Phrasal verbs frecuentes (listas de frecuencia Liu 2011 / PHaVE; nivel A1–A2)';
const items = [{ _source: SOURCE }];
const problems = [];
const contains = (s, p) => s.toLowerCase().includes(p.toLowerCase());
for (const [en, es, exEn, exEs, clEn, clEs] of PHRASAL_VERBS) {
  if (!contains(exEn, clEn)) problems.push(`"${clEn}" no está en "${exEn}"`);
  if (!contains(exEs, clEs)) problems.push(`"${clEs}" no está en "${exEs}"`);
  items.push({ type: 'word', topics: ['phrasal-verbs'], en, es, example: { en: exEn, es: exEs }, translatedBy: 'claude' });
  items.push({ type: 'sentence', topics: ['phrasal-verbs'], en: exEn, es: exEs, cloze: { en: clEn, es: clEs }, translatedBy: 'claude' });
}
if (problems.length) {
  console.error('✖ Revisa estos huecos:\n  ' + problems.join('\n  '));
  process.exit(1);
}

const out = path.join(__dirname, '..', 'content', 'manual', 'phrasal-verbs.json');
fs.writeFileSync(out, JSON.stringify({
  _info: `Generado por scripts/build-phrasal-verbs.js — ${PHRASAL_VERBS.length} phrasal verbs. Edita el script, no este archivo.`,
  items,
}, null, 2) + '\n', 'utf8');
console.log(`✔ ${PHRASAL_VERBS.length} phrasal verbs → ${path.relative(process.cwd(), out)}`);
