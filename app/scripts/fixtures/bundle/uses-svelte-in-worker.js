import credits from "virtual:credits";

console.log(credits, new Worker(new URL("worker-svelte.js", import.meta.url), {type: "module"}));
