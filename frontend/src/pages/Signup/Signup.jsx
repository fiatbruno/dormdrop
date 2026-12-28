import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { User, Mail, Lock, Eye, EyeOff } from "lucide-react";

import { signupSchema } from "../../schemas/authSchemas";
import { registerUser } from "../../api/backendApi";

import AuthLeftPanel from "../../components/AuthLeftPanel/AuthLeftPanel";
import Footer from "../../components/Footer/Footer";
import Navbar from "../../components/Navbar/Navbar";

import "../../components/AuthLeftPanel/AuthPage.css";

import "./Signup.css";

export default function Signup() {
  const [serverError, setServerError] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(signupSchema),
    mode: "onBlur",
  });

  async function onSubmit(data) {
    setServerError("");

    try {
      //         console.log("SIGNUP DATA:", {
      //           name: data.displayName,
      //           studentEmail: data.email,
      //           password: data.password,
      //         });

      await registerUser({
        name: data.displayName,
        email: data.email,
        password: data.password,
      });
      

      navigate("/verify-email", {
        state: { email: data.email },
      });
    } catch (error) {
      const status = error.response?.status;
      const backendMessage = error.response?.data;

      const message =
        typeof backendMessage === "string"
          ? backendMessage
          : backendMessage?.detail || backendMessage?.message || "";

      if (
        status === 409 ||
        (status === 400 &&
          /already exists|already registered|already in use/i.test(message))
      ) {
        setServerError(
          "An account with this email already exists. Please log in.",
        );
      } else {
        setServerError(
          message || "Unable to create your account. Please try again.",
        );
      }
    }
  }
  return (
    <div id="signupPage" className="authPage">
      <Navbar variant="auth" authAction="login" />

      <main className="signupMain authPage__main">
        <AuthLeftPanel />

        <div className="signupRight authPage__form">
          <h1 className="signupTitle">Create your account</h1>

          <p className="signupSubtitle">
            Join your verified campus marketplace.
          </p>

          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="input">
              <label htmlFor="displayName">Display name</label>

              <div
                className={`inputField ${
                  errors.displayName ? "inputError" : ""
                }`}
              >
                <User className="inputicon" aria-hidden="true" />

                <input
                  id="displayName"
                  type="text"
                  placeholder="Alex Morgan"
                  aria-describedby={errors.displayName ? "displayName-error" : undefined}
                  aria-invalid={Boolean(errors.displayName)}
                  {...register("displayName")}
                  className="credentialField"
                />
              </div>

              {errors.displayName && (
                <p className="fieldError" id="displayName-error" role="alert">{errors.displayName.message}</p>
              )}
            </div>

            <div className="input">
              <label htmlFor="email">Campus Email (.edu)</label>

              <div className={`inputField ${errors.email ? "inputError" : ""}`}>
                <Mail className="inputicon" aria-hidden="true" />

                <input
                  id="email"
                  type="email"
                  placeholder="you@college.edu"
                  aria-describedby={errors.email ? "email-error email-help" : "email-help"}
                  aria-invalid={Boolean(errors.email)}
                  {...register("email")}
                  className="credentialField"
                />
              </div>

              {errors.email && (
                <p className="fieldError" id="email-error" role="alert">{errors.email.message}</p>
              )}

              <p className="inputHelp" id="email-help">
                Use your school-issued .edu email address.
              </p>
            </div>

            <div className="input">
              <label htmlFor="password">Password</label>

              <div
                className={`inputField ${errors.password ? "inputError" : ""}`}
              >
                <Lock className="inputicon" aria-hidden="true" />

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••••••"
                  aria-describedby={errors.password ? "password-error password-help" : "password-help"}
                  aria-invalid={Boolean(errors.password)}
                  {...register("password")}
                  className="credentialField"
                />

                {showPassword ? (
                  <button type="button" aria-label="Hide password"
                    className="eyeIcon"
                    onClick={() => setShowPassword(false)}
                  ><EyeOff aria-hidden="true" /></button>
                ) : (
                  <button type="button" aria-label="Show password"
                    className="eyeIcon"
                    onClick={() => setShowPassword(true)}
                  ><Eye aria-hidden="true" /></button>
                )}
              </div>

              {errors.password && (
                <p className="fieldError" id="password-error" role="alert">{errors.password.message}</p>
              )}

              <p className="inputHelp" id="password-help">Use at least 8 characters.</p>
            </div>

            <div className="input">
              <label htmlFor="confirmPassword">Confirm password</label>

              <div
                className={`inputField ${
                  errors.confirmPassword ? "inputError" : ""
                }`}
              >
                <Lock className="inputicon" aria-hidden="true" />

                <input
                  id="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="••••••••••••"
                  aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  {...register("confirmPassword")}
                  className="credentialField"
                />

                {showConfirmPassword ? (
                  <button type="button" aria-label="Hide confirmation password"
                    className="eyeIcon"
                    onClick={() => setShowConfirmPassword(false)}
                  ><EyeOff aria-hidden="true" /></button>
                ) : (
                  <button type="button" aria-label="Show confirmation password"
                    className="eyeIcon"
                    onClick={() => setShowConfirmPassword(true)}
                  ><Eye aria-hidden="true" /></button>
                )}
              </div>

              {errors.confirmPassword && (
                <p className="fieldError" id="confirmPassword-error" role="alert">{errors.confirmPassword.message}</p>
              )}
            </div>

            {serverError && (
              <p className="serverError" role="alert">
                {serverError}
              </p>
            )}

            <button type="submit" className="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating account..." : "Create account"}
            </button>
          </form>

          <div className="loginAccount">
            <p>
              Already have an account? <Link to="/login">Log in</Link>
            </p>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
