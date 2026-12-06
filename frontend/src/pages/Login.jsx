import { useState } from "react";
import { useAuth } from "../hooks/useAuth.js";
import {
  confirmPhoneOtp,
  getAuthErrorMessage,
  requestPhoneOtp,
  signIn,
} from "../services/authService.js";
import { validation } from "../utils/validation.js";
import "../styles/Login.css";

export default function Login() {
  const [method, setMethod] = useState("phone");
  const [step, setStep] = useState("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmationResult, setConfirmationResult] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const { authError } = useAuth();

  async function sendCode() {
    setIsSubmitting(true);
    setMessage("");
    setNotice("");
    try {
      const result = await requestPhoneOtp(`+91${phone}`);
      setConfirmationResult(result);
      setOtp("");
      setStep("otp");
      setNotice("A 6-digit verification code was sent by SMS.");
    } catch (error) {
      setMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  function continueWithPhone(event) {
    event.preventDefault();
    const error = validation.mobile(phone);
    if (error) {
      setMessage(error);
      return;
    }

    void sendCode();
  }

  async function verifyOtp(event) {
    event.preventDefault();
    if (!/^\d{6}$/.test(otp)) {
      setMessage("Enter the 6-digit code.");
      return;
    }
    if (!confirmationResult) {
      setMessage("Request a new verification code before continuing.");
      return;
    }

    setIsSubmitting(true);
    setMessage("");
    setNotice("");
    try {
      await confirmPhoneOtp(confirmationResult, otp);
      setSignedIn(true);
      setOtp("");
      setNotice("Your phone number is verified and you are signed in.");
    } catch (error) {
      setMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  function changePhone() {
    setOtp("");
    setConfirmationResult(null);
    setSignedIn(false);
    setMessage("");
    setNotice("");
    setStep("phone");
  }

  function changeMethod() {
    setMethod((current) => current === "phone" ? "email" : "phone");
    setStep("phone");
    setPhone("");
    setOtp("");
    setConfirmationResult(null);
    setSignedIn(false);
    setMessage("");
    setNotice("");
  }

  async function submitEmail(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const error = validation.email(data.email);
    if (error) {
      setMessage(error);
      return;
    }

    setIsSubmitting(true);
    setMessage("");
    setNotice("");
    try {
      await signIn(data);
      setSignedIn(true);
      setNotice("You are signed in to your Mekala account.");
    } catch (cause) {
      setMessage(getAuthErrorMessage(cause));
    } finally {
      setIsSubmitting(false);
    }
  }

  const visibleMessage = message || authError;

  return (
    <section className="login-page">
      <div className="login-card">
        <aside className="login-visual" aria-label="Mekala sheep and goat butcher">
          <div className="login-visual-brand"><img alt="" className="login-brand-mark" src="/mekala-logo.png" /> MEKALA.STORE</div>
          <div className="login-visual-copy">
            <span>GOOD FOOD STARTS HERE</span>
            <h2>Your butcher counter, just a sign-in away.</h2>
            <p>Find your favourites, keep track of orders, and make the next meal memorable.</p>
          </div>
        </aside>

        <div className="login-content">
          <div className="login-heading">
            <p className="eyebrow">WELCOME TO MEKALA</p>
            <h1>
              {signedIn
                ? "You’re signed in"
                : method === "email"
                ? "Sign in with email"
                : step === "phone"
                ? "Sign in with your mobile"
                : "Enter your OTP"}
            </h1>
            <p className="login-intro">
              {signedIn
                ? "Your sign-in is complete and your Mekala account is ready."
                : method === "email"
                ? "Enter the email address and password for your account."
                : step === "phone"
                ? "We’ll use a one-time passcode to help you access your account."
                : <>Enter the 6-digit code for <strong>+91 {phone}</strong>.</>}
            </p>
          </div>

          {method === "phone" && (
            <div className="login-steps" aria-label={`Step ${step === "phone" ? "1" : "2"} of 2`}>
              <span className={step === "phone" ? "login-step is-current" : "login-step is-complete"}>
                <span>1</span> Mobile
              </span>
              <span className="login-step-line" />
              <span className={step === "otp" ? "login-step is-current" : "login-step"}>
                <span>2</span> OTP
              </span>
            </div>
          )}

          {signedIn ? (
            <div className="login-success">
              <p className="otp-preview-note" role="status">{notice}</p>
              <a className="button button-primary login-submit" href="/">
                Continue to the store <span aria-hidden="true">→</span>
              </a>
            </div>
          ) : method === "email" ? (
            <form className="login-form" onSubmit={submitEmail}>
              <label className="login-label" htmlFor="login-email">Email address</label>
              <input
                autoComplete="email"
                className="login-text-input"
                id="login-email"
                name="email"
                onChange={() => setMessage("")}
                placeholder="you@example.com"
                required
                type="email"
              />
              <label className="login-label" htmlFor="login-password">Password</label>
              <input
                autoComplete="current-password"
                className="login-text-input"
                id="login-password"
                name="password"
                onChange={() => setMessage("")}
                required
                type="password"
              />
              {visibleMessage && <p className="login-message" role="alert">{visibleMessage}</p>}
              <button className="button button-primary login-submit" disabled={isSubmitting} type="submit">
                {isSubmitting ? "Signing in..." : "Sign in with email"} <span aria-hidden="true">→</span>
              </button>
            </form>
          ) : step === "phone" ? (
            <form className="login-form" onSubmit={continueWithPhone}>
              <label className="login-label" htmlFor="mobile-number">Mobile number</label>
              <div className="phone-input">
                <span aria-hidden="true">+91</span>
                <input
                  autoComplete="tel-national"
                  id="mobile-number"
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(event) => {
                    setPhone(event.target.value.replace(/\D/g, "").slice(0, 10));
                    setMessage("");
                  }}
                  placeholder="10-digit mobile number"
                  type="tel"
                  value={phone}
                  aria-describedby="mobile-hint"
                  required
                />
              </div>
              <p className="login-field-hint" id="mobile-hint">Enter your 10-digit Indian mobile number.</p>
              {visibleMessage && <p className="login-message" role="alert">{visibleMessage}</p>}
              <button className="button button-primary login-submit" disabled={isSubmitting} type="submit">
                {isSubmitting ? "Sending code..." : "Continue with OTP"} <span aria-hidden="true">→</span>
              </button>
            </form>
          ) : (
            <form className="login-form" onSubmit={verifyOtp}>
              {notice && <div className="otp-preview-note" role="status">{notice}</div>}
              <label className="login-label" htmlFor="otp-code">6-digit verification code</label>
              <input
                autoComplete="one-time-code"
                className="otp-input"
                id="otp-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => {
                  setOtp(event.target.value.replace(/\D/g, "").slice(0, 6));
                  setMessage("");
                }}
                placeholder="------"
                type="text"
                value={otp}
                required
              />
              {visibleMessage && <p className="login-message" role="alert">{visibleMessage}</p>}
              <button className="button button-primary login-submit" disabled={isSubmitting} type="submit">
                {isSubmitting ? "Verifying..." : "Verify and sign in"} <span aria-hidden="true">→</span>
              </button>
              <button className="change-phone" disabled={isSubmitting} onClick={() => void sendCode()} type="button">Resend code</button>
              <button className="change-phone" disabled={isSubmitting} onClick={changePhone} type="button">← Change mobile number</button>
            </form>
          )}

          {!signedIn && (
            <>
              <button className="change-phone login-method-toggle" disabled={isSubmitting} onClick={changeMethod} type="button">
                {method === "phone" ? "Use email and password instead" : "Sign in with phone OTP instead"}
              </button>
              <p className="login-register">
                {method === "email"
                  ? <>New to Mekala? <a href="/register">Create an account</a></>
                  : "New to Mekala? Your account will be created after OTP verification."}
              </p>
            </>
          )}
          <p className="login-terms">By continuing, you agree to our <a href="/contact">Terms</a> and <a href="/contact">Privacy Policy</a>.</p>
        </div>
      </div>
    </section>
  );
}
