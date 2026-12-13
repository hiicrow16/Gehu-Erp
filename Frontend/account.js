/* Shared "Change password" form for the student, faculty and admin dashboards.
   Usage: gehuPasswordForm(document.getElementById("someBox"))
   Needs config.js (window.API_BASE) and a signed-in token in localStorage. */
(function () {
  function el(html) { var t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; }

  window.gehuPasswordForm = function (box) {
    if (!box) return;
    var form = el(
      '<form class="pw-form" autocomplete="on" novalidate>' +
        '<label>Current password<input type="password" name="current" autocomplete="current-password" required></label>' +
        '<label>New password<input type="password" name="next" autocomplete="new-password" minlength="6" required></label>' +
        '<label>Repeat new password<input type="password" name="again" autocomplete="new-password" minlength="6" required></label>' +
        '<p class="pw-hint">At least 6 characters. Don\'t reuse a password from another site.</p>' +
        '<p class="pw-msg" role="status" aria-live="polite"></p>' +
        '<button type="submit" class="btn pri">Change password</button>' +
      '</form>'
    );
    box.innerHTML = "";
    box.appendChild(form);
    var msg = form.querySelector(".pw-msg"), btn = form.querySelector("button");
    function say(text, ok) { msg.textContent = text; msg.className = "pw-msg " + (ok ? "ok" : "bad"); }

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var cur = form.current.value, next = form.next.value, again = form.again.value;
      if (!cur || !next) return say("Fill in all three fields.");
      if (next.length < 6) return say("The new password needs at least 6 characters.");
      if (next !== again) return say("The two new passwords don't match.");
      btn.disabled = true; btn.textContent = "Saving…"; msg.textContent = "";
      try {
        var r = await fetch(window.API_BASE + "/auth/change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") },
          body: JSON.stringify({ currentPassword: cur, newPassword: next }),
        });
        var d = await r.json().catch(function () { return {}; });
        if (d.success) { form.reset(); say("Password changed. Use the new one next time you sign in.", true); }
        else say(d.message || "Could not change the password.");
      } catch (err) {
        say("Couldn't reach the server. Try again in a moment.");
      } finally {
        btn.disabled = false; btn.textContent = "Change password";
      }
    });
  };
})();
