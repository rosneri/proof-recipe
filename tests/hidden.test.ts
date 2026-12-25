import { describe, expect, it } from "vitest";
import { addressRule, carriedBy, looksRandom, namesSecret } from "../src/address.js";
import { everyText, fromEnvironment, Hidden, hideable } from "../src/hidden.js";

describe("addresses", () => {
  const clean = addressRule();
  it.each([
    ["https://app.test/magic?token=MAGIC-1&next=%2Fhome#access_token=abc", "https://app.test/magic?token=…&next=…"],
    ["http://staging:pw@127.0.0.1:4701/", "http://127.0.0.1:4701/"],
    ["https://staging:pw@app.test", "https://app.test"],
    ["GET /invite/Zk3TOKENINPATH-SECRETq9: 404", "GET /invite/…: 404"],
    ["/orders/3f2a9c1e-1111-4222-8333-444455556666/lines", "/orders/3f2a…/lines"],
    ["Went to /callback?code=OAUTH then on", "Went to /callback?code=… then on"],
    ["page.goto: net::ERR_FAILED at http://a.test/x?token=abc#t=1", "page.goto: net::ERR_FAILED at http://a.test/x?token=…"],
    ["/reset#token=abc", "/reset"],
    ["wss://a.test/live?key=1", "wss://a.test/live?key=…"],
    ["/search?q=", "/search?q="],
    ["https://app.test/a[1]?token=abc", "https://app.test/a[1]?token=…"],
    ["(see https://app.test/x?token=abc)", "(see https://app.test/x?token=…)"],
    ["Went to /cb?token=a(b)c.", "Went to /cb?token=…."],
    ["/reset/Kd82nVb5XqZt", "/reset/…"],
    ["/invite/a8f3k2", "/invite/…"],
    ["/reset-password/k3j9x2m7qpz", "/reset-password/…"],
    ["/accept-invite/8h2kq5w9zt", "/accept-invite/…"],
    ["/invites/accept/p4z8v1nn6w", "/invites/accept/…"],
    ["/i/Kv7pQ2xT", "/i/…"],
  ])("%s", (from, to) => {
    expect(clean(from)).toBe(to);
    expect(clean(to)).toBe(to);
  });

  it.each([
    "/blog/my-first-post-of-2024", "/iphone-15-vs-iphone-16-review", "and/or, 3/4 of it", "/account/settings", "a / b", "https://app.test/crew/ada", "Ada </b> x", "./src/a.ts", "/ProfileSettingsPage/edit",
    "/releases/v1.63.0", "/2024/12/24/notes", "/api/v2/InvoiceLineItems", "/reset/password", "/verify/step-2", "/accept-invite/thanks", "/share/2024", "/invoices/7",
  ])("leaves %s", (text) => expect(clean(text)).toBe(text));

  it("shows a parameter the flow calls safe", () => {
    expect(addressRule(["id"])("/invoice?id=7&token=x")).toBe("/invoice?id=7&token=…");
  });

  it("knows what an address carried", () => {
    expect(carriedBy("https://u:p4ssw0rd-x@a.test/cb?code=OAUTHCODE9SECRET&page=2#access_token=tok3nTok3nTok3n").map((each) => each.name)).toEqual([
      "the password in an address", '"code" in an address', '"access_token" in an address',
    ]);
  });

  it("tells random words from written ones", () => {
    for (const word of ["eyJhbGciOi.eyJzdWIi", "4bf92f3577b34da6a3ce929d0e0e4736", ["sk", "live", "51HxYzAbCdEfGh1234567890"].join("_")]) expect(looksRandom(word), word).toBe(true);
    for (const word of ["getting-started-with-playwright", "ConfirmationDialog", "20241224", "member-42"]) expect(looksRandom(word), word).toBe(false);
  });

  it("knows a secret by its field's name", () => {
    for (const name of ["password", "apiKey", "API_KEY", "card_cvc", "accessToken", "userPassword", "cardNumber"]) expect(namesSecret(name), name).toBe(true);
    for (const name of ["email", "method", "key", "author", "pinned", "keyboard", "passes", "title"]) expect(namesSecret(name), name).toBe(false);
  });
});

describe("hidden values", () => {
  it("takes out a value that a message cut short", () => {
    const hidden = new Hidden([{ value: "Wq8xYt3LmN5pRs7v", name: "recovery code" }]);
    expect(hidden.text('Expected "Wq8xYt3LmN…". Saw "nothing…"')).not.toContain("Wq8x");
    expect(hidden.text("nothing of it here…")).toBe("nothing of it here…");
  });

  it("knows the passwords flows take from the environment", () => {
    const env = { APP_PASSWORD: "correct-horse-9", HOME: "/root", ADA_EMAIL: "ada@app.test", TOKEN_FILE: "/run/token", API_KEY: "k-93jd82hd71", PROOF_KEY: "k-000000000" };
    expect(fromEnvironment(namesSecret, env).map((each) => each.name).sort()).toEqual(["API_KEY", "APP_PASSWORD"]);
  });

  it("takes a value out of every text, the longest first", () => {
    const hidden = new Hidden([{ value: "7391-2048", name: "recovery code" }, { value: "7391-2048-99", name: "long code" }]);
    expect(everyText({ a: ["is 7391-2048."], b: { c: "7391-2048-99" }, n: 1, u: undefined }, (text) => hidden.text(text))).toEqual({ a: ["is [hidden: recovery code]."], b: { c: "[hidden: long code]" }, n: 1, u: undefined });
  });

  it("names what is too short or too common instead", () => {
    const hidden = new Hidden([{ value: "Saved", name: "status" }, { value: "42", name: "count" }]);
    expect(hidden.text("Saved 42")).toBe("Saved 42");
    expect([...hidden.left]).toEqual(["status", "count"]);
  });

  it.each([["hunter2", true], ["password", false], ["Ada Lovelace", true], ["2024", false], ["123456", true], ["$4,200", true], ["correcthorsebattery", true]])("%s can be hidden: %s", (value, can) => expect(hideable(value)).toBe(can));
});
