"""
app.py  -  the FACE of Khaansi Ginti (Cough Counter)
It draws the screens and buttons. All thinking happens in khaansi_brain.py.
Start it with 2_start.bat  (or:  python -m streamlit run app.py)
"""
import datetime
import os

import altair as alt
import pandas as pd
import streamlit as st

import khaansi_brain as brain
import khaansi_whose as whose

st.set_page_config(page_title="Khaansi Ginti", page_icon="🫁", layout="wide")


# ---------- read the AI key from my_keys.env (optional) ----------
def read_key():
    if os.path.exists("my_keys.env"):
        for line in open("my_keys.env", encoding="utf-8"):
            if line.startswith("GEMINI_API_KEY="):
                return line.split("=", 1)[1].strip()
    return ""


settings = {"person": "Dadaji", "start_db": brain.START_DB}
saved = brain.read_json(brain.SETTINGS_FILE, {})
settings["person"] = saved.get("person", settings["person"])
if saved.get("version") == 3:           # old versions used a louder line, so we ignore them
    settings["start_db"] = saved.get("start_db", brain.START_DB)
log = brain.read_json(brain.LOG_FILE, {})
owner = whose.read_owner()                      # the ONE person we count for (12 numbers per cough, no sound)
if owner["name"]:
    settings["person"] = owner["name"]          # one name box only: the one on the Whose cough screen
WHO_FILE = os.path.join(brain.DATA_FOLDER, "who_log.json")
who_log = brain.read_json(WHO_FILE, {})

# ---------- header ----------
st.markdown(
    """<div style="background:#0b3d6b;color:white;padding:14px 20px;border-radius:14px">
    <span style="font-size:30px;font-weight:800">🫁 Khaansi Ginti</span>
    <span style="font-size:18px"> &nbsp;·&nbsp; Raat bhar khaansi ki ginti</span><br>
    <span style="color:#ffd27a">This app only COUNTS coughs. It never says why. Only a doctor can.</span>
    </div>""", unsafe_allow_html=True)
st.write("")

tab_test, tab_whose, tab_night, tab_report, tab_card = st.tabs(
    ["🎤 Count coughs", "👤 Whose cough", "🌙 Raat Ki Nigrani", "📊 Subah Ki Report", "✅ Score Card & Settings"])


def sound_picture(result):
    """Draw the loudness line, the red 'loud' line, and a coloured box on each burst."""
    times = [i * brain.SLICE_SECONDS for i in range(len(result["loudness"]))]
    line_df = pd.DataFrame({"Seconds": times, "Loudness (dB)": result["loudness"]})
    base = alt.Chart(line_df).mark_line(color="#0b3d6b").encode(
        x=alt.X("Seconds:Q", title="Seconds"),
        y=alt.Y("Loudness (dB):Q", title="Loudness (dB)", scale=alt.Scale(zero=False)))
    rule = alt.Chart(pd.DataFrame({"y": [result["line"]]})).mark_rule(
        color="red", strokeDash=[6, 4]).encode(y=alt.Y("y:Q", title="Loudness (dB)"))
    boxes = pd.DataFrame([{"start": e["at"], "end": e["at"] + e["length"],
                           "What": "Cough" if e["is_cough"] else "Not a cough"}
                          for e in result["events"]])
    layers = [base, rule]
    if len(boxes):
        layers.insert(0, alt.Chart(boxes).mark_rect(opacity=0.35).encode(
            x=alt.X("start:Q", title="Seconds"), x2="end:Q",
            color=alt.Color("What:N", scale=alt.Scale(domain=["Cough", "Not a cough"],
                                                      range=["#f5a623", "#9aa5b1"]))))
    marks = pd.DataFrame([{"start": e["at"], "No": str(n)} for n, e in
                          enumerate((e for e in result["events"] if e["is_cough"]), 1)])
    if len(marks):
        layers.append(alt.Chart(marks).mark_text(align="left", dx=3, fontSize=18, fontWeight="bold", color="#8a5200").encode(
            x="start:Q", y=alt.value(14), text="No:N"))
    st.altair_chart(alt.layer(*layers).properties(height=260), use_container_width=True)


# =================================================================
# Screen 1: count the coughs (the main screen)
# =================================================================
with tab_test:
    left, right = st.columns([1, 1.6])
    with left:
        st.subheader("Press, then cough")
        st.caption("It listens for 10 seconds. Sit within 1 metre of the laptop. The sound is not saved.")
        use_gemini = st.toggle("Also use Gemini AI for a second check (sends only these 10 seconds)",
                               value=bool(read_key()), disabled=not read_key(),
                               help="Needs internet and a key in my_keys.env. The night watch never sends sound.")
        if st.button("▶️ Start counting", type="primary", use_container_width=True):
            try:
                with st.spinner("Listening... cough now!"):
                    st.session_state["test_sound"] = (brain.listen(10), brain.LISTEN_RATE)
            except Exception as e:
                st.error(f"Could not use the microphone: {e}")
        with st.expander("Other way: record in the browser"):
            clip = st.audio_input("Record", key="clip")
            if clip is not None and st.session_state.get("clip_used") != clip.file_id:
                st.session_state["clip_used"] = clip.file_id
                st.session_state["test_sound"] = brain.read_wav(clip.getvalue())
        with st.expander("How it decides"):
            st.info("Rule 1: loud part shorter than 0.06 s = clap or knock.  "
                    "Rule 2: longer than 1.2 s = talking.  "
                    "Rule 3: the AI ear (YAMNet, on this laptop) listens, and our own trained cough brain gives a cough score. 0.65 or more = cough "
                    "(0.93 if it hears no cough at all in talking or in a very short bang). "
                    "Not sure? It listens once more with the room noise removed, and counts it only at 0.93 or more.")
            if brain.load_ai_ear() is None:
                st.warning("AI ear not found (run 1_install.bat once with internet). "
                           "Using the simple rules only.")
    with right:
        if "test_sound" in st.session_state:
            samples, rate = st.session_state["test_sound"]
            if st.session_state.get("test_result_for") is not st.session_state["test_sound"]:
                with st.spinner("Counting..."):                # count once per test, not on every click
                    st.session_state["test_result"] = brain.final_count(
                        samples, rate, settings["start_db"], read_key() if use_gemini else "")
                st.session_state["test_result_for"] = st.session_state["test_sound"]
            result = st.session_state["test_result"]
            final = result["final"]
            st.markdown(f"<div style='text-align:center;color:#0b3d6b;font-weight:800;line-height:1'>"
                        f"<div style='font-size:220px'>{final}</div>"
                        f"<div style='font-size:48px'>{'cough' if final == 1 else 'coughs'}</div></div>",
                        unsafe_allow_html=True)
            if max(result["loudness"] or [-99]) < -70:
                st.warning("The microphone is almost silent. Check the mic is on and not muted.")
            sound_picture(result)
            st.caption("Each numbered orange box is one counted cough. Grey = a sound that is not counted."
                       + (f" Gemini AI also listened and heard {result['gemini']}." if result["checked"] else ""))
            with st.expander("See each sound"):
                for n, e in enumerate(result["events"], 1):
                    icon = "🟠" if e["is_cough"] else "⚪"
                    st.write(f"{icon} **Sound {n}** at {e['at']} s · {e['length']} s long · "
                             f"cough score {e['score']} → **{e['reason']}**")
            if result["checked"]:
                st.caption("This test sound was also checked by Gemini AI, then not saved.")
            st.session_state["last_result"] = result
            st.caption("Was it right? Mark it in the Score Card tab.")
        else:
            st.write("👈 Press Start counting, then cough.")


# =================================================================
# Screen 2: whose cough (we explain this one; counting does not need it)
# =================================================================
with tab_whose:
    st.subheader("Whose coughs do we count?")
    t1, t2 = st.columns([1, 1])
    new_name = t1.text_input("Name", owner["name"], max_chars=20)
    if new_name != owner["name"]:
        owner["name"] = new_name
        whose.save_owner(owner)
        settings["person"] = new_name or settings["person"]
    t1.caption(f"Taught: {'●' * min(3, len(owner['prints']))}{'○' * max(0, 3 - len(owner['prints']))} · "
               "saved only on this laptop (data/owner.json). Teach with the mic you will use.")
    if t2.button(f"🎤 Teach {owner['name'] or 'this person'}'s cough (cough 3 times in 6 s)", use_container_width=True):
        try:
            with st.spinner("Cough 3 times now…"):
                teach = brain.count_coughs(brain.listen(6), brain.LISTEN_RATE, settings["start_db"])
            prints = whose.prints_of(teach)
            if len(prints) < 2:
                t2.warning(f"Heard {len(prints)} cough. Please cough 3 times, a little louder, and teach again.")
            else:
                owner["prints"] = prints[-whose.MAX_PRINTS:]          # teaching again starts fresh
                whose.save_owner(owner)
                t2.success(f"Learnt {owner['name']}'s cough ({len(prints)} heard).")
        except Exception as e:
            t2.error(f"Could not use the microphone: {e}")
    st.caption("Every cough gets one of three answers: this person, someone else, or Not sure. "
               "Coughs less than 1.2 s apart are judged together. Too close to tell = Not sure. It can still mix up two people.")
    last = st.session_state.get("test_result")
    split = whose.split_one(last, owner) if last else None
    if split and last["final"] > 0:
        st.write("The last count, split by person:")
        a, b, c = st.columns(3)
        a.metric(owner["name"] or "This person", split["me"])
        b.metric("Someone else", split["other"])
        c.metric("Not sure", split["unsure"])


# =================================================================
# Screen 3: the night watch
# =================================================================
with tab_night:
    st.subheader(f"Raat Ki Nigrani for {settings['person']}")
    st.write("Keep the laptop near the bed, plugged in. It listens 10 seconds at a time, "
             "counts, and **throws the sound away**. Only the number is saved.")
    c1, c2 = st.columns(2)
    start = c1.button("▶️ Start night watch", type="primary", use_container_width=True)
    c2.button("⏹ Stop", use_container_width=True)   # pressing any button stops the loop
    if start:
        box = st.empty()
        total_tonight = 0
        try:
            while True:
                samples = brain.listen(10)                         # 10 seconds in memory
                result = brain.count_coughs(samples, brain.LISTEN_RATE, settings["start_db"])
                del samples                                        # sound thrown away
                now = datetime.datetime.now()
                split = whose.split_one(result, owner)
                if split:                                          # per night: this person / someone else / not sure
                    n = who_log.setdefault(brain.night_of(now), {"me": 0, "other": 0, "unsure": 0})
                    for k in n:
                        n[k] += split[k]
                    brain.write_json(WHO_FILE, who_log)
                result.pop("clean", None)
                log = brain.add_coughs(log, now, result["coughs"])
                brain.write_json(brain.LOG_FILE, log)              # save after every 10 s
                total_tonight += result["coughs"]
                box.markdown(f"### 👂 Listening… {now:%I:%M %p}\n"
                             f"## {total_tonight} coughs since start")
        except Exception as problem:
            st.error(f"Microphone problem: {problem}")


# =================================================================
# Screen 4: the morning report
# =================================================================
with tab_report:
    nights = sorted(log.keys(), reverse=True)
    if not nights:
        st.write("No nights yet. Run the night watch, or load the practice night in Settings.")
    else:
        night = st.selectbox("Which night?", nights)
        s = brain.night_summary(log, night)
        a, b, c = st.columns(3)
        a.metric("Coughs this night", s["total"])
        b.metric("Most coughs around", s["busiest_hour"])
        c.metric("Nights in a row with cough", brain.nights_with_cough(log))
        if night in who_log:
            w1, w2, w3 = st.columns(3)
            w1.metric(owner["name"] or "This person", who_log[night]["me"])
            w2.metric("Someone else", who_log[night]["other"])
            w3.metric("Not sure", who_log[night]["unsure"])
        table = pd.DataFrame(brain.night_table(log, night), columns=["Hour", "Coughs"])
        st.altair_chart(alt.Chart(table).mark_bar(color="#f5a623").encode(
            x=alt.X("Hour:N", sort=None), y="Coughs:Q").properties(height=300),
            use_container_width=True)
        report = brain.morning_report(log, night, settings["person"])
        st.text(report)
        st.download_button("⬇️ Save report to print", report,
                           file_name=f"khaansi_report_{night}.txt")
        if st.button("✨ Write it in simple Hindi with AI (optional)"):
            text, note = brain.ai_report(log, night, read_key())
            if text:
                st.success(text)
            st.caption(note)
        st.warning("AI can be wrong, please check. This app only counts. "
                   "It cannot say why someone coughs.")


# =================================================================
# Screen 5: score card and settings
# =================================================================
with tab_card:
    st.subheader("✅ My testing score card")
    card = brain.read_json(os.path.join(brain.DATA_FOLDER, "score_card.json"),
                           {"right": 0, "wrong": 0, "notes": []})
    last = st.session_state.get("last_result")
    if last:
        real = st.number_input("How many coughs did you REALLY make in the last test?",
                               min_value=0, max_value=50, value=last.get("final", last["coughs"]))
        if st.button("Save this test"):
            said = last.get("final", last["coughs"])
            ok = real == said
            card["right" if ok else "wrong"] += 1
            card["notes"].append(f"{datetime.datetime.now():%d %b %H:%M}: app said "
                                 f"{said}, real {real}")
            brain.write_json(os.path.join(brain.DATA_FOLDER, "score_card.json"), card)
            st.rerun()
    tests = card["right"] + card["wrong"]
    st.metric("Tests where the count was exactly right",
              f"{card['right']} of {tests}" if tests else "No tests yet")
    for note in card["notes"][-8:]:
        st.write("•", note)

    st.divider()
    st.subheader("⚙️ Settings")
    st.caption(f"Listening for: {settings['person']} (change the name on the Whose cough screen).")
    extra = st.slider("How much louder than the room must a sound start to be? (dB)",
                      4, 20, int(settings["start_db"]),
                      help="Normal: 6. Quiet cough missed? Make it smaller. "
                           "The AI ear still checks every sound.")
    if st.button("Save settings"):
        brain.write_json(brain.SETTINGS_FILE, {"person": settings["person"], "start_db": extra, "version": 3})
        st.rerun()
    if st.button("Load a PRACTICE night (made-up numbers)"):
        log.update(brain.practice_night())
        brain.write_json(brain.LOG_FILE, log)
        st.rerun()                     # draw the report again with the new night
    if st.button("🗑 Delete all saved nights"):
        brain.write_json(brain.LOG_FILE, {})
        st.rerun()

st.caption("Made with ❤️ by Crystal Pamecha, Class 8 · Shri Veer Patta Senior Secondary School, "
           "Amet · At night the sound never leaves this laptop.")
