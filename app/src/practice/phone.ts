// Whether the screen is small, narrow or low, as in the media queries of the components.
import {MediaQuery} from "svelte/reactivity";

/** No room for the button to play along. */
export const tiny = new MediaQuery("(width < 360px)");
export const phone = new MediaQuery("(width < 680px), (height < 500px)");
