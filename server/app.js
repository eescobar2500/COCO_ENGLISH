const path = require('node:path');
const express = require('express');
const { ContentStore } = require('./services/content');
const { ProgressStore } = require('./services/progress');
const { apiRouter } = require('./routes/api');

const ROOT = path.join(__dirname, '..');

function createApp({
  contentFile = path.join(ROOT, 'content', 'content.json'),
  progressFile = path.join(ROOT, 'data', 'progress.json'),
} = {}) {
  const content = new ContentStore(contentFile);
  const progress = new ProgressStore(progressFile);

  const app = express();
  app.use('/api', apiRouter({ content, progress }));
  app.use('/shared', express.static(path.join(ROOT, 'shared')));
  // Íconos Phosphor servidos localmente (funcionan sin internet)
  app.use('/vendor/phosphor', express.static(path.join(ROOT, 'node_modules', '@phosphor-icons', 'web', 'src')));
  app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));
  return app;
}

module.exports = { createApp };
