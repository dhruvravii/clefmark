import { load, save } from './storage.ts';

export type LabelStyle = 'letter' | 'octave' | 'solfege';

export interface Settings {
	labels: LabelStyle;
	/** Colour each label by its letter. */
	colours: boolean;
	/** Show letter names of every line and space at the start of each staff. */
	guides: boolean;
	/** Labels hidden until tapped. */
	quiz: boolean;
	/** null = use the key signature read from the page. */
	key: number | null;
}

const KEY = 'clefmark-settings';
const DEFAULTS: Settings = { labels: 'letter', colours: true, guides: false, quiz: false, key: null };

export const settings: Settings = $state(load(KEY, DEFAULTS));

export function persistSettings() {
	save(KEY, $state.snapshot(settings));
}
