// Icons come from the bundled Lucide set, as in Storybook: without it Iconify would fetch them from its API
// during the tests.
import { addCollection } from '@iconify/vue';
import { icons } from '@iconify-json/lucide';

addCollection(icons);
