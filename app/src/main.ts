import {mount} from "svelte";
import App from "./App.svelte";
import "./theme.css";

const target = document.getElementById("app");
if (target) mount(App, {target});  // it is missing if the browser is too old, see index.html
