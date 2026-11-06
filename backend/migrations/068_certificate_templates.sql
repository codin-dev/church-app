-- Certificate templates: the title and text each certificate type is printed with, one text for men and one
-- for women, edited by the secretariat in Settings → Modele adeverințe. The default_* columns keep the text
-- shipped here, so "Textul inițial" can restore it. Fields are <span data-field="…">, optional parts
-- <span data-optional>; see backend/src/services/certificateText.ts.
CREATE TABLE IF NOT EXISTS certificate_templates (
    certificate_type VARCHAR(50) PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    body_male TEXT NOT NULL,
    body_female TEXT NOT NULL,
    sign_pastor BOOLEAN NOT NULL,
    sign_secretary BOOLEAN NOT NULL,
    default_title VARCHAR(200) NOT NULL,
    default_body_male TEXT NOT NULL,
    default_body_female TEXT NOT NULL,
    default_sign_pastor BOOLEAN NOT NULL,
    default_sign_secretary BOOLEAN NOT NULL,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT certificate_templates_signed CHECK (sign_pastor OR sign_secretary)
);

INSERT INTO certificate_templates (
    certificate_type, title, body_male, body_female, sign_pastor, sign_secretary,
    default_title, default_body_male, default_body_female, default_sign_pastor, default_sign_secretary
)
SELECT v.certificate_type, v.title, v.body_male, v.body_female, v.sign_pastor, v.sign_secretary,
       v.title, v.body_male, v.body_female, v.sign_pastor, v.sign_secretary
FROM (VALUES
  ('transfer', 'ADEVERINȚĂ', $tpl$<p>Prin prezenta adeverim că fratele <strong><span data-field="nume">Numele persoanei</span></strong> a fost membru în <span data-field="biserica">Numele bisericii noastre</span> <span data-field="perioada">Perioada de membru</span>.</p><p><span data-optional="true">A fost botezat în apă în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Menționăm că, pe toată perioada cât a fost membru în <span data-field="biserica">Numele bisericii noastre</span>, fratele nu a fost pus sub disciplina bisericii, beneficiind de calitatea de „membru cu drepturi depline”.</p><p>Se eliberează această adeverință pentru a se transfera ca membru de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p>$tpl$,
   $tpl$<p>Prin prezenta adeverim că sora <strong><span data-field="nume">Numele persoanei</span></strong> a fost membră în <span data-field="biserica">Numele bisericii noastre</span> <span data-field="perioada">Perioada de membru</span>.</p><p><span data-optional="true">A fost botezată în apă în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Menționăm că, pe toată perioada cât a fost membră în <span data-field="biserica">Numele bisericii noastre</span>, sora nu a fost pusă sub disciplina bisericii, beneficiind de calitatea de „membru cu drepturi depline”.</p><p>Se eliberează această adeverință pentru a se transfera ca membru de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p>$tpl$,
   TRUE, TRUE),
  ('membership', 'ADEVERINȚĂ', $tpl$<p>Prin prezenta adeverim că fratele <strong><span data-field="nume">Numele persoanei</span></strong><span data-optional="true">, născut la data de <span data-field="data_nasterii">Data nașterii</span>,</span> este membru în <span data-field="biserica">Numele bisericii noastre</span><span data-optional="true"> din <span data-field="membru_din">Membru din (luna și anul)</span></span>.</p><p><span data-optional="true">A fost botezat în apă în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Este membru activ înregistrat al comunității noastre, participând regulat la activitățile spirituale și la slujbe.</p><p>Prezenta adeverință se eliberează pentru a-i servi la nevoie și este valabilă 6 (șase) luni de la data emiterii.</p>$tpl$,
   $tpl$<p>Prin prezenta adeverim că sora <strong><span data-field="nume">Numele persoanei</span></strong><span data-optional="true">, născută la data de <span data-field="data_nasterii">Data nașterii</span>,</span> este membră în <span data-field="biserica">Numele bisericii noastre</span><span data-optional="true"> din <span data-field="membru_din">Membru din (luna și anul)</span></span>.</p><p><span data-optional="true">A fost botezată în apă în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Este membră activă înregistrată a comunității noastre, participând regulat la activitățile spirituale și la slujbe.</p><p>Prezenta adeverință se eliberează pentru a-i servi la nevoie și este valabilă 6 (șase) luni de la data emiterii.</p>$tpl$,
   TRUE, TRUE),
  ('sunday_school', 'ADEVERINȚĂ', $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elev la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>La solicitarea părinților, eliberăm prezenta adeverință pentru a-i servi la unitatea de învățământ unde este elev, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
   $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elevă la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>La solicitarea părinților, eliberăm prezenta adeverință pentru a-i servi la unitatea de învățământ unde este elevă, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
   FALSE, TRUE),
  ('sunday_school_initial', 'ADEVERINȚĂ', $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elev la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>Eliberăm prezenta adeverință la cererea părinților, pentru a-i servi la unitatea de învățământ unde este elev, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
   $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elevă la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>Eliberăm prezenta adeverință la cererea părinților, pentru a-i servi la unitatea de învățământ unde este elevă, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
   FALSE, TRUE)
) AS v(certificate_type, title, body_male, body_female, sign_pastor, sign_secretary)
ON CONFLICT (certificate_type) DO NOTHING;
