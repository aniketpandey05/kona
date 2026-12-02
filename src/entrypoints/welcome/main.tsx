import { render } from 'preact';
import { applyTheme, loadTheme, watchTheme } from '../../core/theme';
import { Welcome } from './Welcome';
// Kona's own page, so it gets the fonts as well as the tokens, 3g keeps them
// out of the panel, not out of the rooms that are ours.
import '../../design/fonts.css';
import '../../design/tokens.css';
import './welcome.css';

// This page is Kona's, so it answers to the choice made in the popup. Without
// these two lines it was the one room of ours that stayed cream whatever you
// had chosen.
void loadTheme().then(applyTheme);
watchTheme(applyTheme);

render(<Welcome />, document.getElementById('app')!);
