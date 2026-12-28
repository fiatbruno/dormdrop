
import "./Login.css";
import "../../components/AuthLeftPanel/AuthPage.css";

import { useEffect, useRef, useState } from "react";
import useAuth from "../../hooks/useAuth";

import AuthLeftPanel from "../../components/AuthLeftPanel/AuthLeftPanel.jsx";
import Footer from "../../components/Footer/Footer.jsx";

import {
  useNavigate,
  useLocation,
  Link,
} from "react-router-dom";

import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema } from "../../schemas/authSchemas.js";
import { loginUser } from "../../api/backendApi.js";
import Navbar from "../../components/Navbar/Navbar.jsx";

function SuspensionDialog({ days, onClose }) {
  const dialog = useRef(null);

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="suspension-dialog"
      aria-labelledby="suspension-title"
      onClose={onClose}
    >
      <h2 id="suspension-title">Account suspended</h2>
      <p>
        Your account is suspended for {days} more {days === 1 ? "day" : "days"} or less.
        You can sign in once the suspension expires.
      </p>
      <button type="button" onClick={() => dialog.current.close()}>Close</button>
    </dialog>
  );
}

function Login() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    mode: "onBlur",
  });

  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [suspensionDays, setSuspensionDays] = useState(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const returnTo = location.state?.from;
  const requestedDestination = typeof returnTo === "string" ? returnTo : returnTo?.pathname;

  const destination =
    typeof requestedDestination === "string" &&
    requestedDestination.startsWith("/") &&
    !requestedDestination.startsWith("//") &&
    !requestedDestination.startsWith("/\\") &&
    requestedDestination !== "/login" &&
    requestedDestination !== "/admin/login"
      ? requestedDestination
      : "/home";

  const onSubmit = async (data) => {
    setError("");

    try {
      const response = await loginUser(data);

      login(response.data.token);

      navigate(destination === requestedDestination && typeof returnTo === "object"
        ? { pathname: destination, search: returnTo.search || "", hash: returnTo.hash || "" }
        : destination, {
        replace: true,
      });
    } catch (requestError) {
      const response = requestError.response;
      if (response?.status === 403 && response.data?.code === "ACCOUNT_SUSPENDED"
          && Number.isSafeInteger(response.data.daysRemaining) && response.data.daysRemaining > 0) {
        setSuspensionDays(response.data.daysRemaining);
      } else if (response?.status === 401) {
        setError("Invalid email or password.");
      } else if (response?.status === 403) {
        setError("Please verify your email before logging in.");
      } else {
        setError("Unable to sign in. Please try again.");
      }
    }
  };

  return (
    <div id="loginPage" className="authPage">
      {suspensionDays !== null && (
        <SuspensionDialog days={suspensionDays} onClose={() => setSuspensionDays(null)} />
      )}
      <Navbar variant="auth" />

      <main className="loginMain authPage__main">
        <AuthLeftPanel />

        <div className="loginRight authPage__form">
          <h1 className="loginFormTitle">
            Welcome back
          </h1>

          <p>Your next campus find is waiting.</p>
          {location.state?.accountDeleted && <p role="status">Your account was deleted.</p>}

          <form onSubmit={handleSubmit(onSubmit)}>
            <div className="input">
              <label htmlFor="email">
                Campus Email (.edu)
              </label>

              <div
                className={`inputField ${
                  errors.email ? "inputError" : ""
                }`}
              >
                <Mail className="inputicon" aria-hidden="true" />

                <input
                  type="text"
                  id="email"
                  placeholder="Joe@augustana.edu"
                  aria-describedby={errors.email ? "email-error email-help" : "email-help"}
                  aria-invalid={Boolean(errors.email)}
                  {...register("email")}
                  className="credentialField"
                />
              </div>

              {errors.email && (
                <p className="fieldError" id="email-error" role="alert">
                  {errors.email.message}
                </p>
              )}

              <p className="inputHelp" id="email-help">
                Use the .edu email issued by your school.
              </p>
            </div>

            <div className="input">
              <label htmlFor="password">
                Password
              </label>

              <div
                className={`inputField ${
                  errors.password ? "inputError" : ""
                }`}
              >
                <Lock className="inputicon" aria-hidden="true" />

                <input
                  type={
                    showPassword
                      ? "text"
                      : "password"
                  }
                  id="password"
                  placeholder="•••••••••••"
                  aria-describedby={errors.password ? "password-error" : undefined}
                  aria-invalid={Boolean(errors.password)}
                  {...register("password")}
                  className="credentialField"
                />

                {showPassword ? (
                  <button type="button" aria-label="Hide password"
                    className="eyeIcon"
                    onClick={() =>
                      setShowPassword(false)
                    }
                  ><EyeOff aria-hidden="true" /></button>
                ) : (
                  <button type="button" aria-label="Show password"
                    className="eyeIcon"
                    onClick={() =>
                      setShowPassword(true)
                    }
                  ><Eye aria-hidden="true" /></button>
                )}
              </div>

              {errors.password && (
                <p className="fieldError" id="password-error" role="alert">
                  {errors.password.message}
                </p>
              )}

              <div className="forgotPassword">
                <Link to="/forgot-password">
                  Forgot password?
                </Link>
              </div>
            </div>

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Logging in..."
                : "Log In"}
            </button>
          </form>

          <div className="createAccount">
            <p>
              New to DormDrop?{" "}
              <Link to="/signup">
                Create an account
              </Link>
            </p>
          </div>

          <div className="campusInfoBox">
            <ShieldCheck className="campusInfoIcon" />

            <div className="campusInfoText">
              <h3>Made for your campus</h3>

              <p>
                A verified .edu email is required to use
                DormDrop.
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default Login;
