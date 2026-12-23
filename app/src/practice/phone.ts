// Whether the screen is small, narrow or low, as in the media queries of the components.
import {MediaQuery} from "svelte/reactivity";

export const phone = new MediaQuery("(width < 680px), (height < 500px)");
