import { renderStudio } from 'sanity';
import config from '../sanity.config.ts';

const studio = document.getElementById('studio');
if (studio) renderStudio(studio, config, { basePath: '/studio' });
