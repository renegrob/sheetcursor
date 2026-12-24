import {mount} from "svelte";
import App from "./App.svelte";
import {startNewest} from "./offline/newest.ts";
import "./theme.css";

const target = document.getElementById("app");
if (target) void startNewest().then(() => mount(App, {target}));  // it is missing if the browser is too old, see index.html
