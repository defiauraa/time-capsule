import React, { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { PrivyProvider, usePrivy, useWallets, useLogin } from "@privy-io/react-auth";
import { baseSepolia } from "viem/chains";

// Small bridge so the plain-JS page can use Privy: login with Google or email,
// and get the Ethereum provider of the wallet Privy makes for the person.
let api = null, ready;
const readyP = new Promise(r => (ready = r));
const listeners = new Set();

function Bridge(){
  const { ready: pReady, authenticated, logout, user } = usePrivy();
  const { wallets, ready: wReady } = useWallets();
  const pend = React.useRef(null);
  const { login } = useLogin({
    onComplete: () => {},
    onError: (e) => { if (pend.current) { pend.current.rej(new Error(String(e || "cancelled"))); pend.current = null; } }
  });
  const embedded = wallets.find(w => w.walletClientType === "privy");
  useEffect(() => {
    api = {
      authenticated, user,
      login: (method) => new Promise((res, rej) => { pend.current = { res, rej }; login(method ? { loginMethods:[method] } : undefined); }),
      logout,
      email: () => (user && (user.google?.email || user.email?.address)) || "",
      provider: async () => { if (!embedded) throw new Error("no wallet yet"); await embedded.switchChain(baseSepolia.id).catch(() => {}); return embedded.getEthereumProvider(); },
      address: () => embedded ? embedded.address : ""
    };
    if (pReady && wReady) ready(api);
    if (pend.current && authenticated && embedded) { pend.current.res(api); pend.current = null; }
    listeners.forEach(f => { try { f(api); } catch (e) {} });
  }, [pReady, wReady, authenticated, user, embedded && embedded.address]);
  return null;
}

window.PrivyAuth = {
  start(appId){
    if (this._started) return readyP; this._started = true;
    const el = document.createElement("div"); el.id = "privy-root"; document.body.appendChild(el);
    createRoot(el).render(
      <PrivyProvider appId={appId} config={{
        loginMethods: ["google", "email"],
        appearance: { theme: "light", accentColor: "#1652F0", landingHeader: "Sign in to Time Capsule", showWalletLoginFirst: false },
        defaultChain: baseSepolia, supportedChains: [baseSepolia],
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } }
      }}><Bridge/></PrivyProvider>);
    return readyP;
  },
  onChange(f){ listeners.add(f); return () => listeners.delete(f); }
};
