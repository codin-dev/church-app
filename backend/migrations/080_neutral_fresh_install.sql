-- A fresh install carries neutral documents: certificate and request templates, the first letter type
-- and the legal texts lose the wording of one denomination (the statute and cult named in the letter, the
-- brother/sister address, the e-mail addresses of somebody else). The same texts are the `empty` starter
-- template (backend/src/starterTemplates), which the tests compare against this migration.
--
-- Runs only on a database with no users. An existing install keeps every text it has: it was edited, or read,
-- by real people. The one thing it gets is the list of member commitments its registration form has always shown:
-- the form used to carry that list in its code, and now reads it from the settings. The roles, ministry roles and committee roles from migrations 040, 064, 077 and 079 stay:
-- their names are editable, and their keys are what the code reads.
-- Legal texts keep version 1.0: nobody has accepted one yet, so there is nothing to version.
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM users) THEN
    INSERT INTO church_settings (setting_key, setting_value, updated_at)
    VALUES ('membership_commitments', $tpl$["Mărturisirea de credință a Bisericii Penticostale din România","Statutul de organizare și funcționare al Cultului Creștin Penticostal","Rânduiala și îndatoririle membrilor bisericii"]$tpl$, CURRENT_TIMESTAMP)
    ON CONFLICT (setting_key) DO NOTHING;
    RETURN;
  END IF;

  UPDATE certificate_templates SET
    title = $tpl$ADEVERINȚĂ$tpl$, default_title = $tpl$ADEVERINȚĂ$tpl$,
    body_male = $tpl$<p>Prin prezenta adeverim că domnul <strong><span data-field="nume">Numele persoanei</span></strong> a fost membru în <span data-field="biserica">Numele bisericii noastre</span> <span data-field="perioada">Perioada de membru</span>.</p><p><span data-optional="true">A fost botezat în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Menționăm că, pe toată perioada cât a fost membru în <span data-field="biserica">Numele bisericii noastre</span>, domnul a beneficiat de toate drepturile de membru.</p><p>Se eliberează această adeverință pentru a se transfera ca membru de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p>$tpl$,
    default_body_male = $tpl$<p>Prin prezenta adeverim că domnul <strong><span data-field="nume">Numele persoanei</span></strong> a fost membru în <span data-field="biserica">Numele bisericii noastre</span> <span data-field="perioada">Perioada de membru</span>.</p><p><span data-optional="true">A fost botezat în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Menționăm că, pe toată perioada cât a fost membru în <span data-field="biserica">Numele bisericii noastre</span>, domnul a beneficiat de toate drepturile de membru.</p><p>Se eliberează această adeverință pentru a se transfera ca membru de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p>$tpl$,
    body_female = $tpl$<p>Prin prezenta adeverim că doamna <strong><span data-field="nume">Numele persoanei</span></strong> a fost membră în <span data-field="biserica">Numele bisericii noastre</span> <span data-field="perioada">Perioada de membru</span>.</p><p><span data-optional="true">A fost botezată în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Menționăm că, pe toată perioada cât a fost membră în <span data-field="biserica">Numele bisericii noastre</span>, doamna a beneficiat de toate drepturile de membru.</p><p>Se eliberează această adeverință pentru a se transfera ca membru de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p>$tpl$,
    default_body_female = $tpl$<p>Prin prezenta adeverim că doamna <strong><span data-field="nume">Numele persoanei</span></strong> a fost membră în <span data-field="biserica">Numele bisericii noastre</span> <span data-field="perioada">Perioada de membru</span>.</p><p><span data-optional="true">A fost botezată în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Menționăm că, pe toată perioada cât a fost membră în <span data-field="biserica">Numele bisericii noastre</span>, doamna a beneficiat de toate drepturile de membru.</p><p>Se eliberează această adeverință pentru a se transfera ca membru de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'transfer'
    AND title = default_title AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE certificate_templates SET
    title = $tpl$ADEVERINȚĂ$tpl$, default_title = $tpl$ADEVERINȚĂ$tpl$,
    body_male = $tpl$<p>Prin prezenta adeverim că domnul <strong><span data-field="nume">Numele persoanei</span></strong><span data-optional="true">, născut la data de <span data-field="data_nasterii">Data nașterii</span>,</span> este membru în <span data-field="biserica">Numele bisericii noastre</span><span data-optional="true"> din <span data-field="membru_din">Membru din (luna și anul)</span></span>.</p><p><span data-optional="true">A fost botezat în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Este membru activ înregistrat al comunității noastre, participând regulat la activitățile acesteia.</p><p>Prezenta adeverință se eliberează pentru a-i servi la nevoie și este valabilă 6 (șase) luni de la data emiterii.</p>$tpl$,
    default_body_male = $tpl$<p>Prin prezenta adeverim că domnul <strong><span data-field="nume">Numele persoanei</span></strong><span data-optional="true">, născut la data de <span data-field="data_nasterii">Data nașterii</span>,</span> este membru în <span data-field="biserica">Numele bisericii noastre</span><span data-optional="true"> din <span data-field="membru_din">Membru din (luna și anul)</span></span>.</p><p><span data-optional="true">A fost botezat în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Este membru activ înregistrat al comunității noastre, participând regulat la activitățile acesteia.</p><p>Prezenta adeverință se eliberează pentru a-i servi la nevoie și este valabilă 6 (șase) luni de la data emiterii.</p>$tpl$,
    body_female = $tpl$<p>Prin prezenta adeverim că doamna <strong><span data-field="nume">Numele persoanei</span></strong><span data-optional="true">, născută la data de <span data-field="data_nasterii">Data nașterii</span>,</span> este membră în <span data-field="biserica">Numele bisericii noastre</span><span data-optional="true"> din <span data-field="membru_din">Membru din (luna și anul)</span></span>.</p><p><span data-optional="true">A fost botezată în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Este membră activă înregistrată a comunității noastre, participând regulat la activitățile acesteia.</p><p>Prezenta adeverință se eliberează pentru a-i servi la nevoie și este valabilă 6 (șase) luni de la data emiterii.</p>$tpl$,
    default_body_female = $tpl$<p>Prin prezenta adeverim că doamna <strong><span data-field="nume">Numele persoanei</span></strong><span data-optional="true">, născută la data de <span data-field="data_nasterii">Data nașterii</span>,</span> este membră în <span data-field="biserica">Numele bisericii noastre</span><span data-optional="true"> din <span data-field="membru_din">Membru din (luna și anul)</span></span>.</p><p><span data-optional="true">A fost botezată în data de <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p><p>Este membră activă înregistrată a comunității noastre, participând regulat la activitățile acesteia.</p><p>Prezenta adeverință se eliberează pentru a-i servi la nevoie și este valabilă 6 (șase) luni de la data emiterii.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'membership'
    AND title = default_title AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE certificate_templates SET
    title = $tpl$ADEVERINȚĂ$tpl$, default_title = $tpl$ADEVERINȚĂ$tpl$,
    body_male = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elev la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>La solicitarea părinților, eliberăm prezenta adeverință pentru a-i servi la unitatea de învățământ unde este elev, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    default_body_male = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elev la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>La solicitarea părinților, eliberăm prezenta adeverință pentru a-i servi la unitatea de învățământ unde este elev, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    body_female = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elevă la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>La solicitarea părinților, eliberăm prezenta adeverință pentru a-i servi la unitatea de învățământ unde este elevă, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    default_body_female = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elevă la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>La solicitarea părinților, eliberăm prezenta adeverință pentru a-i servi la unitatea de învățământ unde este elevă, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'sunday_school'
    AND title = default_title AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE certificate_templates SET
    title = $tpl$ADEVERINȚĂ$tpl$, default_title = $tpl$ADEVERINȚĂ$tpl$,
    body_male = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elev la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>Eliberăm prezenta adeverință la cererea părinților, pentru a-i servi la unitatea de învățământ unde este elev, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    default_body_male = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elev la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>Eliberăm prezenta adeverință la cererea părinților, pentru a-i servi la unitatea de învățământ unde este elev, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    body_female = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elevă la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>Eliberăm prezenta adeverință la cererea părinților, pentru a-i servi la unitatea de învățământ unde este elevă, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    default_body_female = $tpl$<p>Se adeverește prin prezenta că <strong><span data-field="nume_copil">Numele copilului</span></strong>, elevă la <strong><span data-field="scoala">Școala</span></strong> în clasa <strong><span data-field="clasa">Clasa</span></strong>, participă în mod activ la cursurile de Religie care au loc la <strong><span data-field="biserica">Numele bisericii noastre</span></strong>.</p><p>Eliberăm prezenta adeverință la cererea părinților, pentru a-i servi la unitatea de învățământ unde este elevă, în vederea completării situației școlare la materia RELIGIE.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'sunday_school_initial'
    AND title = default_title AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE certificate_request_templates SET
    body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit transferarea mea de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p><p>Motivul transferării este personal.</p><p>Cunoscând regulile bisericii, îmi asum responsabilitatea acestei cereri.</p>$tpl$,
    default_body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit transferarea mea de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p><p>Motivul transferării este personal.</p><p>Cunoscând regulile bisericii, îmi asum responsabilitatea acestei cereri.</p>$tpl$,
    body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit transferarea mea de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p><p>Motivul transferării este personal.</p><p>Cunoscând regulile bisericii, îmi asum responsabilitatea acestei cereri.</p>$tpl$,
    default_body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit transferarea mea de la <span data-field="biserica">Numele bisericii noastre</span> la <span data-field="biserica_transfer">Biserica la care se transferă</span>.</p><p>Motivul transferării este personal.</p><p>Cunoscând regulile bisericii, îmi asum responsabilitatea acestei cereri.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'transfer'
    AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE certificate_request_templates SET
    body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe de confirmare a calității mele de membru activ în <span data-field="biserica">Numele bisericii noastre</span>.</p><p>Am nevoie de acest document în scopuri administrative.</p>$tpl$,
    default_body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe de confirmare a calității mele de membru activ în <span data-field="biserica">Numele bisericii noastre</span>.</p><p>Am nevoie de acest document în scopuri administrative.</p>$tpl$,
    body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe de confirmare a calității mele de membră activă în <span data-field="biserica">Numele bisericii noastre</span>.</p><p>Am nevoie de acest document în scopuri administrative.</p>$tpl$,
    default_body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe de confirmare a calității mele de membră activă în <span data-field="biserica">Numele bisericii noastre</span>.</p><p>Am nevoie de acest document în scopuri administrative.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'membership'
    AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE certificate_request_templates SET
    body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru participarea copilului meu la programul pentru copii al bisericii.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Adeverința este necesară pentru înscrierea copilului la disciplina „Religie” în cadrul școlii publice.</p>$tpl$,
    default_body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru participarea copilului meu la programul pentru copii al bisericii.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Adeverința este necesară pentru înscrierea copilului la disciplina „Religie” în cadrul școlii publice.</p>$tpl$,
    body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru participarea copilului meu la programul pentru copii al bisericii.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Adeverința este necesară pentru înscrierea copilului la disciplina „Religie” în cadrul școlii publice.</p>$tpl$,
    default_body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru participarea copilului meu la programul pentru copii al bisericii.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Adeverința este necesară pentru înscrierea copilului la disciplina „Religie” în cadrul școlii publice.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'sunday_school'
    AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE certificate_request_templates SET
    body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru înscrierea copilului meu la disciplina „Religie” în cadrul școlii publice.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Solicit adeverința inițială, fără includerea notelor de la programul pentru copii al bisericii.</p>$tpl$,
    default_body_male = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnatul <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru înscrierea copilului meu la disciplina „Religie” în cadrul școlii publice.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Solicit adeverința inițială, fără includerea notelor de la programul pentru copii al bisericii.</p>$tpl$,
    body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru înscrierea copilului meu la disciplina „Religie” în cadrul școlii publice.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Solicit adeverința inițială, fără includerea notelor de la programul pentru copii al bisericii.</p>$tpl$,
    default_body_female = $tpl$<p style="text-align:center"><strong>CĂTRE COMITETUL <span data-field="biserica">Numele bisericii noastre</span></strong></p><p>Subsemnata <strong><span data-field="nume">Numele solicitantului</span></strong>, prin prezenta solicit emiterea unei adeverințe pentru înscrierea copilului meu la disciplina „Religie” în cadrul școlii publice.</p><p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p><p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p><p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p><p>Solicit adeverința inițială, fără includerea notelor de la programul pentru copii al bisericii.</p>$tpl$,
    updated_at = NOW()
  WHERE certificate_type = 'sunday_school_initial'
    AND body_male = default_body_male AND body_female = default_body_female;

  UPDATE letter_types SET
    title = $tpl$SCRISOARE DE INFORMARE$tpl$,
    body_male = $tpl$<p>Stimate domn <strong><span data-field="nume">Numele destinatarului</span></strong>,</p><p>Vă scriem pentru că de o bună bucată de vreme nu ați mai participat la activitățile și la viața comunității noastre. Ne-ați lipsit.</p><p>Potrivit regulilor comunității noastre, calitatea de membru presupune participarea la viața acesteia. Înainte de a lua orice hotărâre privind evidența membrilor, dorim să aflăm de la dumneavoastră cum doriți să continuați:</p><ul><li>să reveniți în comunitate;</li><li>să vă transferați la o altă biserică (vă vom elibera adeverința de transfer);</li><li>să vă retrageți din calitatea de membru (retragerea se comunică în scris).</li></ul><p>Vă rugăm să ne răspundeți în termen de 30 de zile de la primirea acestei scrisori, în scris sau într-o discuție cu un reprezentant al conducerii bisericii. Dacă nu vom primi niciun răspuns, comitetul bisericii va hotărî cu privire la calitatea dumneavoastră de membru.</p><p>Vă așteptăm.</p>$tpl$,
    body_female = $tpl$<p>Stimată doamnă <strong><span data-field="nume">Numele destinatarului</span></strong>,</p><p>Vă scriem pentru că de o bună bucată de vreme nu ați mai participat la activitățile și la viața comunității noastre. Ne-ați lipsit.</p><p>Potrivit regulilor comunității noastre, calitatea de membru presupune participarea la viața acesteia. Înainte de a lua orice hotărâre privind evidența membrilor, dorim să aflăm de la dumneavoastră cum doriți să continuați:</p><ul><li>să reveniți în comunitate;</li><li>să vă transferați la o altă biserică (vă vom elibera adeverința de transfer);</li><li>să vă retrageți din calitatea de membră (retragerea se comunică în scris).</li></ul><p>Vă rugăm să ne răspundeți în termen de 30 de zile de la primirea acestei scrisori, în scris sau într-o discuție cu un reprezentant al conducerii bisericii. Dacă nu vom primi niciun răspuns, comitetul bisericii va hotărî cu privire la calitatea dumneavoastră de membră.</p><p>Vă așteptăm.</p>$tpl$,
    updated_at = NOW()
  WHERE name = $tpl$Scrisoare de informare$tpl$;

  UPDATE legal_documents SET content = $legal$# Politica de Confidențialitate

## 1. Introducere

Această Politică de Confidențialitate descrie modul în care {{church_name}} colectează, utilizează și protejează informațiile dumneavoastră personale.

## 2. Date colectate

Colectăm următoarele tipuri de date personale:
- Nume și prenume
- Data nașterii
- Adresa de email
- Număr de telefon
- Adresa poștală
- Informații despre apartenența la biserică

## 3. Scopul colectării datelor

Datele sunt colectate în scopul:
- Gestionării membrilor bisericii
- Comunicării cu membrii
- Generării de adeverințe și certificate
- Organizării activităților bisericii

## 4. Păstrarea datelor

Datele sunt păstrate atât timp cât sunteți membru al bisericii și pentru o perioadă de 5 ani după încetarea calității de membru, pentru scopuri de arhivare și conformitate legală.

## 5. Drepturile dumneavoastră

Aveți următoarele drepturi:
- Dreptul de acces la datele personale
- Dreptul la rectificarea datelor
- Dreptul la ștergerea datelor
- Dreptul la portabilitatea datelor
- Dreptul de a retrage consimțământul

## 6. Securitatea datelor

Implementăm măsuri tehnice și organizatorice pentru protejarea datelor dumneavoastră împotriva accesului neautorizat, pierderii sau distrugerii.

## 7. Cookie-uri

Site-ul utilizează cookie-uri tehnice necesare pentru funcționarea platformei.

## 8. Servicii terțe

Putem folosi servicii terțe pentru:
- Găzduire (hosting)
- Trimitere email-uri

## 9. Contact

Pentru orice întrebări privind confidențialitatea datelor, ne puteți contacta la: {{church_email}}$legal$ WHERE document_type = 'privacy_policy' AND version = '1.0';

  UPDATE legal_documents SET content = $legal$# Termeni și Condiții

## 1. Acceptarea termenilor

Prin utilizarea acestei platforme, acceptați acești Termeni și Condiții în totalitate.

## 2. Descrierea serviciului

Platforma {{church_name}} este destinată gestionării membrilor bisericii și oferă următoarele funcționalități:
- Autentificare și gestionare cont
- Vizualizare informații personale
- Solicitare adeverințe
- Comunicare cu biserica

## 3. Înregistrare și cont utilizator

Pentru a utiliza platforma, trebuie să:
- Fiți membru al bisericii
- Furnizați informații corecte și actuale
- Păstrați confidențialitatea parolei
- Nu permiteți altor persoane să vă utilizeze contul

## 4. Utilizarea acceptabilă

Vă obligați să:
- Utilizați platforma doar în scopuri legitime
- Nu încercați să accesați neautorizat date ale altor utilizatori
- Nu distribuiți informații false sau înșelătoare
- Nu încălcați drepturile altor utilizatori

## 5. Proprietate intelectuală

Tot conținutul platformei, inclusiv design, cod și documente, este proprietatea bisericii.

## 6. Limitarea răspunderii

Biserica nu este responsabilă pentru:
- Indisponibilitatea temporară a platformei
- Pierderea de date cauzată de probleme tehnice
- Eventualele daune rezultate din utilizarea platformei

## 7. Modificări ale termenilor

Biserica își rezervă dreptul de a modifica acești termeni în orice moment. Utilizatorii vor fi notificați despre modificări.

## 8. Rezilierea contului

Biserica poate suspenda sau șterge contul dumneavoastră în cazul încălcării acestor termeni.

## 9. Legea aplicabilă

Acești termeni sunt guvernați de legislația română.

## 10. Contact

Pentru întrebări despre acești termeni, contactați-ne la: {{church_email}}$legal$ WHERE document_type = 'terms_of_service' AND version = '1.0';
END
$migration$;
