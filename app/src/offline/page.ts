// Which version of the app this page is: the address of its code, which is made from the content.
const code = import.meta.url;

/** Asks a service worker. One that doesn't know the question never answers. */
export function ask(worker: ServiceWorker, question: {kind: string; until?: number}): Promise<boolean> {
  const {port1, port2} = new MessageChannel();
  return new Promise(done => {
    port1.onmessage = ({data}) => done(data);
    worker.postMessage({...question, page: code}, [port2]);
  });
}

/** A file of the app whose address has no version. The service worker answers with that of this page's version, also if it is newer itself. */
export const fetchOwn = (address: string) => fetch(address, {headers: {"X-Page": code}});
