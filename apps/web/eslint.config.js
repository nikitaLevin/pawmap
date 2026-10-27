import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import globals from 'globals';

import { baseConfig } from '../../eslint.config.js';

const webConfig = [
  ...nextCoreWebVitals,
  ...baseConfig,
  {
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
];

export default webConfig;
