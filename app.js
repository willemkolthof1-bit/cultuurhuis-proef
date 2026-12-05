/* Digitaal Cultuurhuis Tynaarlo - weergave in de browser. Gegevens komen uit data.js. */
(function () {
  "use strict";
  const D = window.CH;
  const main = document.getElementById("inhoud");

  // Bouwt een element; tekst gaat altijd als tekst, nooit als HTML.
  function h(tag, attrs, ...kinderen) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
    }
    for (const kind of kinderen.flat(3)) if (kind || kind === 0) e.append(kind);
    return e;
  }

  const onthoud = {
    get(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* niet erg */ } }
  };

  const alsDatum = s => { const [j, m, d] = s.split("-").map(Number); return new Date(j, m - 1, d); };
  const vandaag = (() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); })();
  const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const lang = d => d.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", year: d.getFullYear() === vandaag.getFullYear() ? undefined : "numeric" });
  const kort = d => d.toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });

  // Herhalende activiteiten worden uitgeschreven tot 31 dagen vooruit.
  function komende() {
    const uit = [];
    const stap = { "wekelijks": 7, "tweewekelijks": 14, "maandelijks": 28 };
    for (const a of D.activiteiten) {
      const eerste = alsDatum(a.datum);
      const einde = a.einddatum ? alsDatum(a.einddatum) : null;
      const n = stap[a.herhaling];
      if (n) {
        let d = eerste;
        for (let i = 0; i < 500 && d <= plus(vandaag, 31); i++) {
          if (d >= vandaag && (!einde || d <= einde)) uit.push({ ...a, op: d, tot: null });
          d = a.herhaling === "maandelijks"
            ? new Date(eerste.getFullYear(), eerste.getMonth() + i + 1, eerste.getDate())
            : plus(d, n);
        }
      } else if ((einde || eerste) >= vandaag) {
        uit.push({ ...a, op: eerste < vandaag ? vandaag : eerste, tot: einde && einde > eerste ? einde : null });
      }
    }
    return uit.sort((x, y) => x.op - y.op || x.begin.localeCompare(y.begin));
  }

  const orgId = naam => (D.organisaties.find(o => o.naam === naam) || {}).id;

  function kaart(a) {
    const wanneer = [a.tot ? "t/m " + kort(a.tot) : "", a.begin ? a.begin + (a.eind ? " – " + a.eind : "") + " uur" : ""].filter(Boolean).join(", ");
    const id = a.organisatie && orgId(a.organisatie);
    return h("article", { class: "kaart" + (a.afgelast ? " afgelast" : "") },
      h("div", { class: "datum" }, h("b", {}, a.op.getDate()), h("span", {}, a.op.toLocaleDateString("nl-NL", { month: "short" }))),
      h("div", {},
        h("h3", {}, a.afgelast ? h("em", {}, "Afgelast: ") : null, a.titel),
        h("p", { class: "meta" }, [wanneer, a.locatie, a.dorp || "gemeentebreed"].filter(Boolean).join(" · ")),
        a.omschrijving ? h("p", {}, a.omschrijving) : null,
        h("p", { class: "labels" },
          a.rubriek ? h("span", {}, a.rubriek) : null,
          h("span", {}, a.groep),
          a.herhaling ? h("span", {}, a.herhaling) : null,
          a.doelgroep ? h("span", {}, a.doelgroep) : null,
          a.kosten ? h("span", {}, a.kosten) : null),
        (a.bijlagen || []).length ? h("p", { class: "bijlagen" }, a.bijlagen.map(n => {
          const pdf = n.endsWith(".pdf"), url = "bijlagen/" + n;
          return h("a", { href: url, target: "_blank", rel: "noopener" },
            pdf ? "📄 Bekijk de folder (PDF)" : h("img", { src: url, alt: "Poster: " + a.titel, loading: "lazy" }));
        })) : null,
        h("p", { class: "meer" },
          id ? h("a", { href: "organisaties.html#" + id }, a.organisatie) : a.organisatie,
          a.link ? h("a", { href: a.link, target: "_blank", rel: "noopener" }, "Meer informatie") : null,
          /voorbeeld/i.test(a.bron) ? h("span", { class: "nep" }, "verzonnen voorbeeld") : (a.bron ? h("span", {}, "Bron: " + a.bron.replace(/\s*\(.*\)/, "")) : null))));
  }

  const keuze = (label, opties, waarde, bij) => h("label", {}, label,
    h("select", { onchange: e => bij(e.target.value) },
      opties.map(([v, t]) => h("option", { value: v, selected: v === waarde }, t))));

  function agenda() {
    const f = { rubriek: "", dorp: onthoud.get("ch-dorp"), groep: "", doelgroep: "", wanneer: "", zoek: "" };
    if (f.dorp && !D.dorpen.includes(f.dorp)) f.dorp = "";
    const alles = komende();
    const dorpkeuze = h("select", { onchange: e => { f.dorp = e.target.value; onthoud.set("ch-dorp", f.dorp); teken(); } },
      ["", ...D.dorpen].map(d => {
        const n = d ? alles.filter(a => a.dorp === d).length : 0;
        return h("option", { value: d, selected: d === f.dorp }, (d || "Hele gemeente") + (n ? ` (${n})` : ""));
      }));
    const resultaat = h("div", { "aria-live": "polite" });
    const doelgroepen = [...new Set(D.activiteiten.map(a => a.doelgroep).filter(Boolean))].sort();

    function teken() {
      const grens = { vandaag: 0, week: 6, maand: 30 }[f.wanneer];
      const z = f.zoek.toLowerCase();
      const lijst = alles.filter(a =>
        (!f.dorp || a.dorp === f.dorp || !a.dorp) &&
        (!f.rubriek || a.rubriek === f.rubriek) &&
        (!f.groep || a.groep === f.groep) &&
        (!f.doelgroep || a.doelgroep === f.doelgroep) &&
        (grens === undefined || a.op <= plus(vandaag, grens)) &&
        (!z || [a.titel, a.locatie, a.organisatie, a.omschrijving, a.groep, a.dorp].join(" ").toLowerCase().includes(z)));
      const blokken = [["Vandaag", a => a.op <= vandaag], ["Deze week", a => a.op <= plus(vandaag, 6)],
        ["Binnen een maand", a => a.op <= plus(vandaag, 30)], ["Later", () => true]];
      let rest = lijst;
      const delen = [];
      for (const [naam, test] of blokken) {
        const nu = rest.filter(test);
        rest = rest.filter(a => !test(a));
        if (nu.length) delen.push(h("section", {}, h("h2", {}, naam), nu.slice(0, 60).map(kaart)));
      }
      if (!delen.length) delen.push(h("p", { class: "niets" }, "Niets gevonden. Weet u iets? ", h("a", { href: "aanleveren.html" }, "Lever het aan.")));
      if (f.rubriek === "Sport en wedstrijden" && D.uitslagen) delen.unshift(h("p", {}, h("a", { href: "uitslagen.html" }, "Bekijk de uitslagen van de afgelopen weken \u2192")));
      resultaat.replaceChildren(...delen);
    }

    const knoppen = ["", ...(D.rubrieken || [])].map(r => h("button", { type: "button", "aria-pressed": String(r === f.rubriek),
      onclick: e => { f.rubriek = r; knoppen.forEach(k => k.setAttribute("aria-pressed", String(k === e.currentTarget))); teken(); } }, r || "Alles"));

    main.append(
      h("h1", {}, "Agenda"),
      h("p", { class: "uitleg" }, "Kies uw dorp. De keuze wordt op dit apparaat onthouden."),
      h("div", { class: "rubrieken", role: "group", "aria-label": "Rubriek" }, knoppen),
      h("div", { class: "filters" },
        h("label", { class: "dorp" }, "Uw dorp", dorpkeuze),
        keuze("Wanneer", [["", "Alles"], ["vandaag", "Vandaag"], ["week", "Komende 7 dagen"], ["maand", "Komende 30 dagen"]], "", v => { f.wanneer = v; teken(); }),
        keuze("Soort", [["", "Alle soorten"], ...D.groepen.map(g => [g, g])], "", v => { f.groep = v; teken(); }),
        doelgroepen.length ? keuze("Voor wie", [["", "Alle doelgroepen"], ...doelgroepen.map(g => [g, g])], "", v => { f.doelgroep = v; teken(); }) : null,
        h("label", {}, "Zoeken", h("input", { type: "search", placeholder: "bijvoorbeeld koor", oninput: e => { f.zoek = e.target.value; teken(); } }))),
      resultaat);
    teken();
  }

  // Als main.append, maar lege onderdelen worden overgeslagen en lijsten uitgepakt.
  const zet = (...delen) => main.append(...delen.flat().filter(Boolean));

  function organisaties() {
    const teken = () => {
      const o = D.organisaties.find(x => x.id === location.hash.slice(1));
      main.replaceChildren();
      if (o) {
        const eigen = komende().filter(a => a.organisatie === o.naam);
        zet(h("p", {}, h("a", { href: "#" }, "← Alle organisaties")), h("h1", {}, o.naam),
          h("p", { class: "meta" }, [o.soort, o.dorp].filter(Boolean).join(" · ")),
          o.contact ? h("p", {}, "Contact: " + o.contact) : null,
          o.email ? h("p", {}, h("a", { href: "mailto:" + o.email }, o.email)) : null,
          o.telefoon ? h("p", {}, o.telefoon) : null,
          o.web ? h("p", {}, h("a", { href: o.web, target: "_blank", rel: "noopener" }, "Website")) : null,
          h("h2", {}, "Komende activiteiten"),
          eigen.length ? eigen.map(kaart) : h("p", { class: "niets" }, "Nog geen activiteiten bekend."));
      } else {
        main.append(h("h1", {}, "Organisaties"),
          h("p", { class: "uitleg" }, "Verenigingen, stichtingen, horeca en ondernemers. Contactgegevens tonen we alleen met toestemming."),
          h("ul", { class: "lijst" }, D.organisaties.map(x => h("li", {}, h("a", { href: "#" + x.id }, x.naam),
            h("span", {}, [x.soort, x.dorp].filter(Boolean).join(" · "))))));
      }
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", teken);
    teken();
  }

  function kopieerKnop(haal, label) {
    const knop = h("button", { type: "button", class: "actie", onclick: async () => {
      const t = haal();
      try { await navigator.clipboard.writeText(t); }
      catch (e) { const v = h("textarea", {}, t); document.body.append(v); v.select(); document.execCommand("copy"); v.remove(); }
      knop.textContent = "Gekopieerd ✓"; setTimeout(() => { knop.textContent = label; }, 2500);
    } }, label);
    return knop;
  }

  function weekoverzicht() {
    const f = { dorp: onthoud.get("ch-dorp") || "Vries", dagen: 14 };
    const vak = h("textarea", { rows: 20, "aria-label": "Tekst van het overzicht" });
    const teken = () => {
      const lijst = komende().filter(a => (!f.dorp || a.dorp === f.dorp) && a.op <= plus(vandaag, f.dagen - 1) && !a.afgelast);
      vak.value = `Te doen ${f.dorp ? "in " + f.dorp : "in de gemeente Tynaarlo"} (komende ${f.dagen} dagen)\n\n` +
        (lijst.length ? lijst.map(a => `• ${lang(a.op)}${a.begin ? ", " + a.begin + " uur" : ""}\n  ${a.titel}${a.locatie ? " – " + a.locatie : ""}${/voorbeeld/i.test(a.bron) ? " (verzonnen voorbeeld)" : ""}`).join("\n\n") : "Nog niets bekend.") +
        "\n\nStaat uw activiteit er niet bij? Stuur een berichtje.\nDigitaal Cultuurhuis Tynaarlo";
    };
    main.append(h("h1", {}, "Weekoverzicht"),
      h("p", { class: "uitleg" }, "Kant-en-klare tekst om in een dorpsgroep te plakken. Eerst nalezen, dan kopiëren."),
      h("div", { class: "filters" },
        keuze("Dorp", [["", "Hele gemeente"], ...D.dorpen.map(d => [d, d])], f.dorp, v => { f.dorp = v; teken(); }),
        keuze("Periode", [["7", "7 dagen"], ["14", "14 dagen"], ["31", "31 dagen"]], "14", v => { f.dagen = Number(v); teken(); })),
      vak, kopieerKnop(() => vak.value, "Kopieer de tekst"));
    teken();
  }

  // Indeling van de bekendmakingen; de eerste groep die past wint.
  const SOORTEN = [
    ["Evenementen en cultuur", /evenement|feest|\bmarkt\b|optocht|kermis|muziek|concert|volksvermaken|atelier|survival/i],
    ["Bomen en natuur", /\bkap|\bboom\b|bomen|kastanje/i],
    ["Slopen en asbest", /sloop|slopen|asbest/i],
    ["Uitritten, wegen en leidingen", /uitrit|kabels|leidingen|afsluit/i],
    ["Bouwen en verbouwen", /omgevingsvergunning/i],
    ["Overige meldingen", /./]
  ];

  // Maakt van een lange titel: onderwerp, plek en stand van zaken.
  function ontleed(x) {
    const t = x.titel;
    const stand = /geweigerd/i.test(t) ? "geweigerd" : /ingetrokken/i.test(t) ? "ingetrokken" : /verleend/i.test(t) ? "verleend"
      : /aanvraag/i.test(t) ? "aangevraagd" : /vergunningvrij/i.test(t) ? "vergunningvrij" : "melding";
    const i = t.indexOf(";");
    if (i < 0) return { kop: t, waar: "", stand };
    let waar = t.slice(0, i)
      .replace(/^(reguliere |ingetrokken aanvraag voor een |aanvraag |kennisgeving )?(omgevingsvergunning(vrij)?|sloopmelding)( verleend| geweigerd)?\s*/i, "")
      .trim();
    if (x.dorp && waar.endsWith(" te " + x.dorp)) waar = waar.slice(0, -(x.dorp.length + 4)).trim();
    const kop = t.slice(i + 1).trim();
    return { kop: kop.charAt(0).toUpperCase() + kop.slice(1), waar, stand };
  }

  function gemeente() {
    const B = D.bekendmakingen;
    let dorp = onthoud.get("ch-dorp");
    if (dorp && !D.dorpen.includes(dorp)) dorp = "";
    const uit = h("div", { "aria-live": "polite" });
    const nl = s => s.split("-").reverse().join("-");

    function spelend() {
      const lijst = komende().filter(a => (!dorp || a.dorp === dorp || !a.dorp) && a.op <= plus(vandaag, 31) && !a.afgelast);
      const gezien = new Set();  // een herhalende activiteit één keer noemen
      const eerste = lijst.filter(a => { const k = a.titel + a.dorp; if (gezien.has(k)) return false; gezien.add(k); return true; });
      const blokken = D.groepen.map(g => [g, eerste.filter(a => a.groep === g)]).filter(([, l]) => l.length);
      return h("section", {}, h("h2", {}, "Wat speelt er de komende maand"),
        blokken.length ? h("div", { class: "overzicht" }, blokken.map(([g, l]) => h("div", { class: "vak" }, h("h3", {}, g),
          h("ul", {}, l.map(a => h("li", {}, h("b", {}, kort(a.op)), " " + a.titel,
            h("span", {}, [a.dorp || "gemeentebreed", a.herhaling].filter(Boolean).join(" · "))))))))
          : h("p", { class: "niets" }, "Nog niets bekend voor deze keuze. ", h("a", { href: "aanleveren.html" }, "Lever het aan.")));
    }

    function bekend() {
      const over = B.lijst.filter(x => !dorp || x.dorp === dorp);
      const groepen = SOORTEN.map(([naam]) => [naam, []]);
      for (const x of over) groepen[SOORTEN.findIndex(([, re]) => re.test(x.titel))][1].push(x);
      return h("section", {}, h("h2", {}, "Berichten van de gemeente"),
        h("p", { class: "uitleg" }, "Vergunningen en meldingen van de afgelopen twee weken, uit de open gegevens van overheid.nl. Klik op een onderwerp om het open te klappen." + (B.opgehaald ? " Opgehaald op " + nl(B.opgehaald) + "." : "")),
        over.length ? groepen.filter(([, l]) => l.length).map(([naam, l]) => {
          const plaatsen = [...new Set(l.map(x => x.dorp))].sort((p, q) => (!p) - (!q) || p.localeCompare(q));
          return h("details", { open: naam === SOORTEN[0][0] },
            h("summary", {}, naam, h("small", {}, l.length)),
            plaatsen.map(p => [h("h3", {}, p || "Dorp niet genoemd"),
              h("ul", { class: "kort" }, l.filter(x => x.dorp === p).map(x => {
                const o = ontleed(x);
                return h("li", {}, h("a", { href: x.link, target: "_blank", rel: "noopener" }, o.kop),
                  h("span", {}, [o.waar, o.stand, nl(x.datum)].filter(Boolean).join(" · ")));
              }))]));
        }) : h("p", { class: "niets" }, "Geen recente berichten voor deze keuze."));
    }

    const teken = () => uit.replaceChildren(spelend(), bekend());
    main.append(h("h1", {}, "Cultuur en meer"),
      h("p", { class: "uitleg" }, "Eerst wat er te doen is, geordend per soort. Daaronder de officiële berichten van de gemeente, alleen feitelijk."),
      h("div", { class: "filters" }, h("label", { class: "dorp" }, "Uw dorp",
        h("select", { onchange: e => { dorp = e.target.value; onthoud.set("ch-dorp", dorp); teken(); } },
          ["", ...D.dorpen].map(d => h("option", { value: d, selected: d === dorp }, d || "Hele gemeente"))))),
      uit);
    teken();
  }

  function uitslagen() {
    const U = D.uitslagen;
    let dorp = onthoud.get("ch-dorp"), sport = "";
    if (dorp && !D.dorpen.includes(dorp)) dorp = "";
    const uit = h("div", { "aria-live": "polite" });
    const sporten = [...new Set(U.clubs.map(c => c.sport).filter(Boolean))].sort();

    function teken() {
      const clubs = U.clubs.filter(c => (!dorp || c.dorp === dorp) && (!sport || c.sport === sport));
      const met = [], zonder = [];
      for (const c of clubs) {
        const eigen = x => x.club === c.naam && x.sport === c.sport;
        const x = { c, l: U.lijst.filter(w => w.sport === c.sport && w.clubs.includes(c.naam)),
          p: (U.programma || []).filter(eigen), s: (U.standen || []).filter(eigen) };
        if (x.l.length || x.p.length || x.s.length || (c.info || []).length) met.push(x); else zonder.push(c);
      }
      met.sort((a, b) => (b.l.length + b.p.length > 0) - (a.l.length + a.p.length > 0));
      const dag = d => lang(alsDatum(d)) + (d.startsWith(U.opgehaald.slice(0, 4)) ? "" : " " + d.slice(0, 4));
      const perDag = (l, regel) => [...new Set(l.map(w => w.datum))].map(d => [h("h4", {}, dag(d)),
        h("ul", { class: "kort" }, l.filter(w => w.datum === d).map(regel))]);
      const deel = (titel, aantal, inhoud) => aantal ? h("details", { class: "deel" }, h("summary", {}, titel, h("small", {}, aantal)), inhoud) : null;
      const tabel = s => [h("h4", {}, s.competitie), h("div", { class: "schuif" }, h("table", { class: "stand" },
        h("thead", {}, h("tr", {}, ["#", "Team", "G", "W", "GL", "V", "Pnt", "+", "−"].map(k => h("th", {}, k)))),
        h("tbody", {}, s.regels.map(r => h("tr", {}, r.map(v => h("td", {}, v)))))))];
      const delen = met.map(({ c, l, p, s }) => h("details", { open: met.length === 1 },
        h("summary", {}, `${c.naam} · ${c.sport.toLowerCase()}${c.dorp ? " · " + c.dorp : ""}`,
          l.length ? h("small", {}, l.length + " uitslagen") : null),
        c.toelichting ? h("p", { class: "uitleg" }, c.toelichting) : null,
        (c.info || []).length ? h("ul", { class: "kort" }, c.info.map(i => h("li", {}, i))) : null,
        deel("Uitslagen", l.length, perDag(l, w => h("li", {}, `${w.thuis} – ${w.uit} `, h("b", {}, w.uitslag)))),
        deel("Programma", p.length, perDag(p, w => h("li", {}, h("b", {}, w.tijd + " "), `${w.thuis} – ${w.uit}`))),
        deel("Standen", s.length, s.map(tabel)),
        c.web ? h("p", {}, h("a", { href: c.web, target: "_blank", rel: "noopener" }, "Naar de clubsite")) : null));
      if (!delen.length) delen.push(h("p", { class: "niets" }, "Voor deze keuze staan hier nog geen uitslagen."));
      if (zonder.length) delen.push(h("h2", {}, "Nog geen uitslagen hier"),
        h("ul", { class: "lijst" }, zonder.map(c => h("li", {}, h("b", {}, c.naam),
          h("span", {}, [c.sport, c.dorp, c.toelichting].filter(Boolean).join(" · ")),
          c.web ? h("span", {}, h("a", { href: c.web, target: "_blank", rel: "noopener" }, "Naar de clubsite")) : null))));
      uit.replaceChildren(...delen);
    }

    main.append(h("h1", {}, "Uitslagen"),
      h("p", { class: "uitleg" }, `Klik op een club voor uitslagen, programma, standen en informatie. Volleybal komt uit de open gegevens van de Nevobo (afgelopen ${U.dagen} dagen); voetbal is overgenomen van de clubsites.` +
        (U.opgehaald ? " Opgehaald op " + U.opgehaald.split("-").reverse().join("-") + "." : "")),
      h("div", { class: "filters" },
        h("label", { class: "dorp" }, "Uw dorp", h("select", { onchange: e => { dorp = e.target.value; onthoud.set("ch-dorp", dorp); teken(); } },
          ["", ...D.dorpen].map(d => h("option", { value: d, selected: d === dorp }, d || "Hele gemeente")))),
        keuze("Sport", [["", "Alle sporten"], ...sporten.map(s => [s, s])], "", v => { sport = v; teken(); })),
      uit);
    teken();
  }

  // Aanleverhulp: vaste vragen in gespreksvorm. Er wordt niets automatisch verzonden.
  function aanleveren() {
    const vragen = [
      ["wat", "Wat is er te doen?", "bijvoorbeeld: kerstconcert", true],
      ["wanneer", "Wanneer? Noem de datum en de tijd.", "bijvoorbeeld: zaterdag 19 december, 14.30 uur", true],
      ["waar", "Waar is het?", "naam van de zaal of het adres", true],
      ["dorp", "In welk dorp?", "", true, D.dorpen],
      ["wie", "Voor wie is het en wat kost het?", "bijvoorbeeld: iedereen welkom, gratis", false],
      ["org", "Wie organiseert het?", "vereniging, stichting of bedrijf", false],
      ["extra", "Wilt u nog iets vertellen?", "kort is genoeg", false],
      ["naam", "Wat is uw naam, zodat we iets kunnen navragen?", "voor- en achternaam", true]
    ];
    const antw = {};
    const gesprek = h("div", { class: "gesprek", "aria-live": "polite" });
    const invoer = h("div", { class: "invoer" });
    const ballon = (wie, t) => gesprek.append(h("p", { class: wie }, t));

    function bericht() {
      const r = (k, l) => antw[k] ? `${l}: ${antw[k]}\n` : "";
      return "Nieuwe activiteit voor het Digitaal Cultuurhuis Tynaarlo\n\n" + r("wat", "Wat") + r("wanneer", "Wanneer") + r("waar", "Waar") +
        r("dorp", "Dorp") + r("wie", "Voor wie / kosten") + r("org", "Organisator") + r("extra", "Verder") + r("naam", "Aangeleverd door");
    }

    function stel(i) {
      invoer.replaceChildren();
      if (i >= vragen.length) return klaar();
      const [k, vraag, voorbeeld, verplicht, opties] = vragen[i];
      ballon("vraag", vraag);
      const veld = opties
        ? h("select", { "aria-label": vraag }, h("option", { value: "" }, "Kies een dorp"), opties.map(o => h("option", { value: o }, o)))
        : h("input", { type: "text", placeholder: voorbeeld, "aria-label": vraag, maxlength: 400 });
      const verder = waarde => {
        antw[k] = waarde; ballon("antwoord", waarde || "(overgeslagen)"); stel(i + 1);
      };
      invoer.append(h("form", { onsubmit: e => { e.preventDefault(); const w = veld.value.trim(); if (w || !verplicht) verder(w); else veld.focus(); } },
        veld, h("button", { type: "submit", class: "actie" }, "Verder"),
        verplicht ? null : h("button", { type: "button", onclick: () => verder("") }, "Overslaan")));
      if (i) veld.focus();
    }

    function klaar() {
      ballon("vraag", "Dank u wel. Controleer het bericht en kies hoe u het verstuurt. Een poster of foto voegt u daarbij als bijlage toe.");
      const vak = h("textarea", { rows: 12, "aria-label": "Uw bericht" });
      vak.value = bericht();
      const open = url => window.open(url, "_blank", "noopener");
      invoer.append(vak,
        h("div", { class: "knoppen" },
          h("button", { type: "button", class: "actie", onclick: () => open("https://wa.me/" + D.whatsapp + "?text=" + encodeURIComponent(vak.value)) }, "Zet klaar in WhatsApp"),
          h("button", { type: "button", class: "actie", onclick: () => { location.href = "mailto:" + D.mail + "?subject=" + encodeURIComponent("Activiteit: " + antw.wat) + "&body=" + encodeURIComponent(vak.value); } }, "Zet klaar in e-mail"),
          kopieerKnop(() => vak.value, "Kopieer"),
          h("button", { type: "button", onclick: () => location.reload() }, "Opnieuw beginnen")),
        (!D.mail || !D.whatsapp) ? h("p", { class: "uitleg" }, "Proefopstelling: " + [!D.mail ? "het mailadres" : "", !D.whatsapp ? "het WhatsApp-nummer" : ""].filter(Boolean).join(" en ") + " voor aanleveren is nog niet ingevuld. U kiest de ontvanger nu zelf.") : null);
    }

    main.append(h("h1", {}, "Activiteit aanleveren"),
      h("p", { class: "uitleg" }, "Beantwoord de vragen. Aan het eind staat een bericht voor u klaar; u verstuurt het zelf. Niets komt zonder controle op de website."),
      h("p", { class: "privacy" }, "Privacy: uw antwoorden blijven op dit apparaat tot u zelf verstuurt. We gebruiken uw naam alleen om iets na te vragen."),
      gesprek, invoer,
      h("h2", {}, "Liever niet via de computer?"),
      h("p", {}, "Een poster, een briefje of een telefoontje is ook goed. Een redacteur voert het dan in."));
    stel(0);
  }

  function over() {
    const tabel = rijen => h("ul", { class: "lijst" }, rijen.map(([g, v]) => h("li", {}, h("b", {}, g), h("span", {}, v))));
    const dank = h("p", { class: "uitleg", "aria-live": "polite" });
    main.append(h("h1", {}, "Over het cultuurhuis"),
      h("p", {}, "Eén plek waar u ziet wat er in de gemeente Tynaarlo te doen is: in de hele gemeente of alleen in uw eigen dorp. De toets is eenvoudig: heeft het een datum en een plek, en kunt u erheen of meedoen?"),
      h("h2", {}, "Steunen"),
      h("p", {}, "Het cultuurhuis wil de kosten laag houden. Een bijdrage helpt daarbij."),
      h("p", { class: "knoppen" }, [5, 10, 25].map(b => h("button", { type: "button", class: "actie", onclick: () => { dank.textContent = `Dit is een voorbeeld van de doneerknop (€ ${b}). Betalen kan nog niet.`; } }, "Doneer € " + b))),
      dank,
      h("p", {}, "Ondernemers kunnen later met een bijdrage herkenbaar genoemd worden. Dat heeft geen invloed op wat er geplaatst wordt."),
      h("h2", {}, "Wat plaatsen we wel"), tabel(D.wel),
      h("h2", {}, "Wat plaatsen we niet"), tabel(D.niet));
  }

  ({ index: agenda, organisaties, weekoverzicht, uitslagen, gemeente, aanleveren, over })[document.body.dataset.pagina]();
})();
