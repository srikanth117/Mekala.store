import { useState } from "react";

export default function Contact() {
  const [message, setMessage] = useState("");
  return <section className="content-page narrow-page"><p className="eyebrow">WE'RE HERE TO HELP</p><h1>Contact us</h1>
    <form className="form-card" onSubmit={(event) => { event.preventDefault(); setMessage("The contact form is not connected to a messaging service yet."); }}>
      <label>Your name<input name="name" required /></label><label>Email address<input name="email" type="email" required /></label>
      <label>How can we help?<textarea name="message" rows="4" required /></label>
      {message && <p className="form-error" role="alert">{message}</p>}
      <button className="button button-primary" type="submit">Send message</button>
    </form>
  </section>;
}
