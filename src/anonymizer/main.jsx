import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '../index.css';
import './anon.css';

import React from 'react';
import { createRoot } from 'react-dom/client';
import { AnonymizerApp } from './AnonymizerApp.jsx';

createRoot(document.getElementById('anon-root')).render(
  <React.StrictMode>
    <AnonymizerApp />
  </React.StrictMode>
);
