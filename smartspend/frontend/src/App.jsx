import { useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Auth from "./Auth.jsx";
import Start from "./Start.jsx";
import Layout from "./Layout.jsx";
import { AssistantProvider } from "./AssistantContext.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import ExpensesPage from "./pages/ExpensesPage.jsx";
import AnalysisPage from "./pages/AnalysisPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [showStart, setShowStart] = useState(false);

  if (!token) {
    return (
      <Auth
        onDone={() => {
          setShowStart(true);
          setToken(localStorage.getItem("token"));
        }}
      />
    );
  }
  if (showStart) return <Start onYes={() => setShowStart(false)} />;

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AssistantProvider><Layout /></AssistantProvider>}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
