import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/palettes/dark.class.css';
import '@fontsource-variable/dm-sans';
import './theme/variables.css';
import './theme/app.css';
import './theme/dashboard.css';
import './theme/pages.css';
import './theme/charts.css';
import './theme/forms.css';
import './theme/transactions.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
