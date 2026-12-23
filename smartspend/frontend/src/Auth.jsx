import { useState } from "react";
import { api } from "./api";
import CoinRun from "./CoinRun.jsx";

export default function Auth({ onDone }) {
  const [isNew, setNew] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try {
      const { token } = await api(isNew ? "/auth/register/" : "/auth/login/", data);
      localStorage.setItem("token", token);
      onDone();
    } catch (err) { setError(err.message); }
  }

  return (
    <main className="screen" key={String(isNew)}>
      <CoinRun />
      <h1>{isNew ? "Create your account" : "Welcome back"}</h1>
      <form onSubmit={submit}>
        <label>Username<input name="username" required /></label>
        {isNew && <label>Email<input name="email" type="email" required /></label>}
        <label>Password<input name="password" type="password" minLength={isNew ? 8 : undefined} required /></label>
        <p className="error" role="alert">{error}</p>
        <button className="primary">{isNew ? "Create account" : "Sign in"}</button>
      </form>
      <button className="link" onClick={() => { setNew(!isNew); setError(""); }}>
        {isNew ? "I already have an account" : "Create an account"}
      </button>
    </main>
  );
}
