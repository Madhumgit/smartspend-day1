import { useState } from "react";
import Auth from "./Auth.jsx";
import Start from "./Start.jsx";
import Expenses from "./Expenses.jsx";

export default function App() {
  const [screen, setScreen] = useState(localStorage.getItem("token") ? "expenses" : "auth");
  if (screen === "auth") return <Auth onDone={() => setScreen("start")} />;
  if (screen === "start") return <Start onYes={() => setScreen("expenses")} />;
  return <Expenses onLogout={() => { localStorage.removeItem("token"); setScreen("auth"); }} />;
}
