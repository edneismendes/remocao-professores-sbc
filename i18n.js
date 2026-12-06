/* Texts in Portuguese, English and Spanish. The language comes from ?lang=, then the portfolio's localStorage 'lang',
   then the browser. Each entry is [pt, en, es]. */
(function (root) {
  'use strict';
  var LANGS = ['pt', 'en', 'es'];
  function detect() {
    try { var q = (root.location.search || '').match(/[?&]lang=(pt|en|es)\b/); if (q) return q[1]; } catch (e) { /* no location */ }
    try { var s = root.localStorage.getItem('lang'); if (LANGS.indexOf(s) >= 0) return s; } catch (e) { /* no storage */ }
    var n = (root.navigator && root.navigator.language || 'pt').slice(0, 2).toLowerCase();
    return LANGS.indexOf(n) >= 0 ? n : 'pt';
  }
  var lang = detect();
  var IX = { pt: 0, en: 1, es: 2 }[lang];
  var LOCALE = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' };

  var D = {
    'title': ['Remoção de professores · São Bernardo do Campo', 'Teacher transfer · São Bernardo do Campo', 'Traslado de docentes · São Bernardo do Campo'],
    'subtitle': ['Monte sua lista ordenada de escolas municipais', 'Build your ranked list of municipal schools', 'Arma tu lista ordenada de escuelas municipales'],
    'back': ['Portfólio', 'Portfolio', 'Portafolio'],
    'lang': ['Idioma', 'Language', 'Idioma'],
    'tab.filters': ['Filtros', 'Filters', 'Filtros'], 'tab.list': ['Minha lista', 'My list', 'Mi lista'], 'tab.ind': ['Indicadores', 'Indicators', 'Indicadores'], 'tab.map': ['Mapa', 'Map', 'Mapa'],
    'demo': ['Dados de demonstração: rode o pipeline para carregar o Censo Escolar.', 'Demo data: run the pipeline to load the School Census.', 'Datos de demostración: ejecuta el pipeline para cargar el Censo Escolar.'],
    'load.err': ['Não foi possível carregar a lista de escolas.', 'Could not load the school list.', 'No se pudo cargar la lista de escuelas.'],
    'map.err': ['Mapa indisponível agora (chave do Azure Maps não configurada). A lista e o Excel continuam funcionando.', 'Map unavailable right now (Azure Maps key not configured). The list and the Excel export still work.', 'Mapa no disponible ahora (clave de Azure Maps no configurada). La lista y el Excel siguen funcionando.'],

    // step 1: home
    's1': ['1 · Onde você mora', '1 · Where you live', '1 · Dónde vives'],
    'cep': ['CEP da residência', 'Home postcode (CEP)', 'Código postal (CEP)'],
    'cep.go': ['Calcular distâncias', 'Compute distances', 'Calcular distancias'],
    'cep.hint': ['Ou clique no mapa para marcar sua casa. O CEP fica no seu navegador; só é enviado ao ViaCEP e ao Azure Maps para achar o endereço.', 'Or click the map to mark your home. The postcode stays in your browser; it is only sent to ViaCEP and Azure Maps to find the address.', 'O haz clic en el mapa para marcar tu casa. El CEP queda en tu navegador; solo se envía a ViaCEP y Azure Maps para hallar la dirección.'],
    'cep.bad': ['CEP inválido: use 8 dígitos.', 'Invalid postcode: use 8 digits.', 'CEP inválido: usa 8 dígitos.'],
    'cep.nf': ['Endereço não encontrado para esse CEP.', 'No address found for this postcode.', 'No se encontró dirección para ese CEP.'],
    'cep.busy': ['Procurando o endereço…', 'Looking up the address…', 'Buscando la dirección…'],
    'cep.routing': ['Calculando rotas de carro até {n} escolas…', 'Computing driving routes to {n} schools…', 'Calculando rutas en auto a {n} escuelas…'],
    'cep.ok': ['Distâncias por rota de carro calculadas pelo Azure Maps.', 'Driving-route distances computed by Azure Maps.', 'Distancias por ruta en auto calculadas por Azure Maps.'],
    'cep.line': ['Rotas indisponíveis: usando distância em linha reta.', 'Routes unavailable: using straight-line distance.', 'Rutas no disponibles: usando distancia en línea recta.'],
    'home': ['Sua casa', 'Your home', 'Tu casa'],
    'home.clear': ['Remover', 'Remove', 'Quitar'],

    // step 2: filters
    's2': ['2 · Filtros', '2 · Filters', '2 · Filtros'],
    'f.region': ['Região', 'Region', 'Región'],
    'f.integral': ['Tempo integral', 'Full-time school', 'Jornada completa'],
    'f.creche': ['Creche', 'Day care (creche)', 'Guardería (creche)'],
    'f.balsa': ['Pós-balsa', 'Beyond the ferry', 'Después del ferry'],
    'f.all': ['Todas', 'All', 'Todas'], 'f.yes': ['Sim', 'Yes', 'Sí'], 'f.no': ['Não', 'No', 'No'],
    'f.only': ['Só creche', 'Day care only', 'Solo guardería'], 'f.has': ['Tem creche', 'Has day care', 'Tiene guardería'], 'f.none': ['Sem creche', 'No day care', 'Sin guardería'],
    'f.rooms': ['Salas de aula', 'Classrooms', 'Aulas'],
    'f.dist': ['Distância máxima', 'Maximum distance', 'Distancia máxima'],
    'f.dist.need': ['informe o CEP', 'enter your postcode', 'ingresa tu CEP'],
    'f.prob': ['Chance de vaga mínima', 'Minimum vacancy chance', 'Probabilidad mínima de vacante'],
    'f.any': ['qualquer', 'any', 'cualquiera'],
    'f.reset': ['Limpar filtros', 'Clear filters', 'Limpiar filtros'],
    'f.count': ['{a} de {n} escolas atendem aos filtros', '{a} of {n} schools match the filters', '{a} de {n} escuelas cumplen los filtros'],

    // step 3: ranking
    's3': ['3 · Seus critérios', '3 · Your criteria', '3 · Tus criterios'],
    'w.dist': ['Perto de casa', 'Close to home', 'Cerca de casa'],
    'w.prob': ['Chance de vaga', 'Vacancy chance', 'Probabilidad de vacante'],
    'w.ideb': ['Ideb da escola', 'School Ideb', 'Ideb de la escuela'],
    'w.size': ['Escola maior (mais salas)', 'Larger school (more classrooms)', 'Escuela más grande (más aulas)'],
    'w.0': ['ignorar', 'ignore', 'ignorar'], 'w.5': ['muito', 'a lot', 'mucho'],
    'crit': ['Conte com suas palavras o que importa (opcional, para a IA)', 'Tell in your own words what matters (optional, for the AI)', 'Cuenta con tus palabras qué importa (opcional, para la IA)'],
    'crit.ph': ['Ex.: prefiro anos iniciais, evito a Anchieta no horário de pico, gosto de escolas menores…', 'E.g. I prefer early years, I avoid the Anchieta highway at rush hour, I like smaller schools…', 'Ej.: prefiero años iniciales, evito la Anchieta en hora pico, me gustan las escuelas pequeñas…'],
    'rank.go': ['Gerar lista pelos critérios', 'Rank by my criteria', 'Ordenar por mis criterios'],
    'rank.ai': ['Gerar lista por IA', 'Generate list with AI', 'Generar lista con IA'],
    'rank.ai.busy': ['A IA está ordenando as {n} escolas…', 'The AI is ranking the {n} schools…', 'La IA está ordenando las {n} escuelas…'],
    'rank.ai.off': ['IA indisponível agora; a lista foi gerada pela regra dos seus pesos.', 'AI unavailable right now; the list was ranked with your weights.', 'IA no disponible ahora; la lista se ordenó con tus pesos.'],
    'rank.rule': ['As escolas que atendem aos filtros vêm primeiro; dentro de cada grupo, a ordem segue os pesos acima. Depois ajuste à mão.', 'Schools that match the filters come first; inside each group the order follows the weights above. Then adjust by hand.', 'Las escuelas que cumplen los filtros van primero; dentro de cada grupo el orden sigue los pesos. Luego ajusta a mano.'],

    // step 4: list
    's4': ['4 · Minha lista ({n} escolas)', '4 · My list ({n} schools)', '4 · Mi lista ({n} escuelas)'],
    'list.empty': ['Gere a lista no passo 3: ela inclui todas as escolas, da 1ª à última.', 'Generate the list in step 3: it includes every school, from 1st to last.', 'Genera la lista en el paso 3: incluye todas las escuelas, de la 1ª a la última.'],
    'list.up': ['Subir', 'Move up', 'Subir'], 'list.down': ['Descer', 'Move down', 'Bajar'], 'list.pos': ['Posição', 'Position', 'Posición'],
    'list.search': ['Buscar escola na lista', 'Search a school in the list', 'Buscar escuela en la lista'],
    'list.out': ['fora dos filtros', 'outside filters', 'fuera de los filtros'],
    'xlsx': ['Baixar lista em Excel', 'Download list as Excel', 'Descargar lista en Excel'],
    'xlsx.busy': ['Gerando o arquivo…', 'Building the file…', 'Generando el archivo…'],
    'vagas': ['Tenho a lista oficial de vagas', 'I have the official vacancy list', 'Tengo la lista oficial de vacantes'],
    'vagas.hint': ['Cole linhas "código INEP; vagas" (ou nome da escola; vagas) da portaria da Smed. Com isso a chance de vaga usa as vagas reais.', 'Paste lines "INEP code; vacancies" (or school name; vacancies) from the Smed ordinance. The vacancy chance then uses the real numbers.', 'Pega líneas "código INEP; vacantes" (o nombre; vacantes) de la ordenanza de la Smed. Así la probabilidad usa las vacantes reales.'],
    'vagas.apply': ['Aplicar vagas', 'Apply vacancies', 'Aplicar vacantes'],
    'vagas.ok': ['{n} escolas com vagas oficiais.', '{n} schools with official vacancies.', '{n} escuelas con vacantes oficiales.'],
    'vagas.clear': ['Voltar à estimativa', 'Back to the estimate', 'Volver a la estimación'],

    // map controls
    'm.color': ['Cor das escolas', 'School colour', 'Color de las escuelas'],
    'm.c.prob': ['Chance de vaga', 'Vacancy chance', 'Probabilidad de vacante'], 'm.c.region': ['Região', 'Region', 'Región'],
    'm.choro': ['Socioeconômico (Censo IBGE 2022)', 'Socioeconomic (IBGE Census 2022)', 'Socioeconómico (Censo IBGE 2022)'],
    'm.ch.off': ['Desligado', 'Off', 'Apagado'], 'm.ch.renda': ['Renda média do responsável (R$)', 'Mean income of household head (R$)', 'Ingreso medio del jefe de hogar (R$)'],
    'm.ch.alfab': ['Alfabetização 15+ (%)', 'Literacy 15+ (%)', 'Alfabetización 15+ (%)'], 'm.ch.pop': ['Moradores por setor', 'Residents per tract', 'Residentes por sector'],
    'm.ch.inse': ['Inse das escolas (Saeb)', 'School Inse (Saeb)', 'Inse de las escuelas (Saeb)'],
    'm.ch.none': ['camada de setores ainda não gerada', 'tract layer not built yet', 'capa de sectores aún no generada'],
    'm.names': ['Nomes', 'Names', 'Nombres'],
    'm.layers': ['Camadas', 'Layers', 'Capas'],
    'leg.prob': ['Chance de vaga', 'Vacancy chance', 'Probabilidad de vacante'],
    'f.renda': ['Renda média dos responsáveis (setor) a partir de', 'Mean household-head income (tract) from', 'Ingreso medio de los jefes de hogar (sector) desde'],
    'f.crime': ['Criminalidade no bairro da escola', 'Crime in the school\'s neighbourhood', 'Criminalidad en el barrio de la escuela'],
    'f.crime2': ['até baixa', 'up to low', 'hasta baja'], 'f.crime3': ['até média', 'up to medium', 'hasta media'], 'f.crime4': ['até alta', 'up to high', 'hasta alta'],
    'm.c.renda': ['Renda média dos responsáveis', 'Household-head income', 'Ingreso de los jefes de hogar'],
    'm.op': ['Transparência', 'Transparency', 'Transparencia'],
    'm.crime': ['Criminalidade por bairro (SSP-SP)', 'Crime by neighbourhood (SSP-SP)', 'Criminalidad por barrio (SSP-SP)'],
    'm.cr.n': ['Ocorrências (12 meses)', 'Police reports (12 months)', 'Denuncias (12 meses)'], 'm.cr.t': ['Ocorrências por mil moradores', 'Reports per 1,000 residents', 'Denuncias por mil habitantes'],
    'leg.renda': ['Renda média dos responsáveis no setor da escola', 'Household-head income in the school\'s tract', 'Ingreso de los jefes de hogar en el sector de la escuela'],
    'leg.crime': ['{m} · SSP-SP, {a} a {b}', '{m} · SSP-SP, {a} to {b}', '{m} · SSP-SP, {a} a {b}'],
    'leg.crime.note': ['Contagem de boletins registrados, não é taxa de risco.', 'A count of registered reports, not a risk rate.', 'Conteo de denuncias registradas, no es una tasa de riesgo.'],
    'cl.1': ['muito baixa', 'very low', 'muy baja'], 'cl.2': ['baixa', 'low', 'baja'], 'cl.3': ['média', 'medium', 'media'], 'cl.4': ['alta', 'high', 'alta'], 'cl.5': ['muito alta', 'very high', 'muy alta'],
    'cr.reports': ['ocorrências em 12 meses', 'reports in 12 months', 'denuncias en 12 meses'], 'cr.rate': ['por mil moradores', 'per 1,000 residents', 'por mil habitantes'],
    'cr.noname': ['Área sem bairro no IBGE', 'Area without an IBGE neighbourhood', 'Área sin barrio en el IBGE'],
    'cr.norate': ['poucos moradores para calcular taxa', 'too few residents for a rate', 'pocos habitantes para calcular la tasa'],
    'sc.renda': ['Renda média dos responsáveis (setor)', 'Household-head income (tract)', 'Ingreso de los jefes de hogar (sector)'],
    'sc.crime': ['Criminalidade no bairro', 'Crime in the neighbourhood', 'Criminalidad en el barrio'],
    'x.renda': ['Renda média dos responsáveis (R$)', 'Household-head income (R$)', 'Ingreso jefes de hogar (R$)'], 'x.crime': ['Ocorrências no bairro (12 meses)', 'Reports in the neighbourhood (12 months)', 'Denuncias en el barrio (12 meses)'],
    'lv.high': ['alta', 'high', 'alta'], 'lv.mid': ['média', 'medium', 'media'], 'lv.low': ['baixa', 'low', 'baja'],
    'nodata': ['sem dado', 'no data', 'sin dato'],

    // management and HTPC (teachers' reports, data/gestao.json)
    'f.g.head': ['Gestão e HTPC (relatos de professores)', 'Management and HTPC (teachers\' reports)', 'Gestión y HTPC (relatos de docentes)'],
    'f.g.n': ['· {n} escolas com relato', '· {n} schools reported', '· {n} escuelas con relato'],
    'f.g.all': ['Todas', 'All', 'Todas'], 'f.g.notbad': ['Evitar ruins', 'Avoid bad', 'Evitar malas'], 'f.g.good': ['Só boas', 'Good only', 'Solo buenas'],
    'f.g.hint': ['"Evitar ruins" tira só as escolas com relato negativo; "Só boas" deixa só as com relato positivo. Escolas sem relato ficam em "Evitar ruins" e no HTPC.', '"Avoid bad" drops only schools with a negative report; "Good only" keeps only schools with a positive one. Schools without reports stay under "Avoid bad" and in the HTPC filter.', '"Evitar malas" quita solo las escuelas con relato negativo; "Solo buenas" deja solo las de relato positivo. Las escuelas sin relato quedan en "Evitar malas" y en el HTPC.'],
    'f.hum': ['Gestão humanizada', 'Humane management', 'Gestión humanizada'],
    'f.hum.notbad': ['Tirar as gestões descritas como não humanizadas', 'Drop management described as not humane', 'Quitar las gestiones descritas como no humanizadas'],
    'f.hum.good': ['Só gestões descritas como humanizadas', 'Only management described as humane', 'Solo gestiones descritas como humanizadas'],
    'f.abon': ['Gestão indefere abonada', 'Management refuses leave days (abonada)', 'La gestión niega la abonada'],
    'f.abon.notbad': ['Tirar as que indeferem abonada', 'Drop schools that refuse leave days', 'Quitar las que niegan la abonada'],
    'f.abon.good': ['Só as que não indeferem abonada', 'Only schools that do not refuse leave days', 'Solo las que no niegan la abonada'],
    'f.fam': ['Gestão dá preferência à família', 'Management sides with families', 'La gestión prefiere a la familia'],
    'f.fam.notbad': ['Tirar as que ficam do lado da família', 'Drop schools that side with families', 'Quitar las que se ponen del lado de la familia'],
    'f.fam.good': ['Só as que não tomam o lado da família', 'Only schools that do not side with families', 'Solo las que no toman el lado de la familia'],
    'f.htpc': ['Dia do HTPC', 'HTPC day', 'Día del HTPC'],
    'f.htpc.f': ['Dia do HTPC: posso nos dias marcados (nenhum = qualquer)', 'HTPC day: I can attend on the ticked days (none = any)', 'Día del HTPC: puedo en los días marcados (ninguno = cualquiera)'],
    'd.seg': ['Seg', 'Mon', 'Lun'], 'd.ter': ['Ter', 'Tue', 'Mar'], 'd.qua': ['Qua', 'Wed', 'Mié'], 'd.qui': ['Qui', 'Thu', 'Jue'], 'd.sex': ['Sex', 'Fri', 'Vie'],
    'htpc.online': ['online', 'online', 'en línea'], 'htpc.misto': ['online e presencial', 'online and in person', 'en línea y presencial'], 'htpc.presencial': ['presencial', 'in person', 'presencial'],
    'w.gestao': ['Gestão bem avaliada (relatos)', 'Well-rated management (reports)', 'Gestión bien valorada (relatos)'],
    'g.title': ['Gestão e HTPC · relatos de professores', 'Management and HTPC · teachers\' reports', 'Gestión y HTPC · relatos de docentes'],
    'g.none': ['Ainda sem relato sobre esta escola.', 'No reports about this school yet.', 'Aún no hay relatos sobre esta escuela.'],
    'g.src': ['Opiniões de professores reunidas no levantamento "Remoção 2026"; não é dado oficial e pode mudar com a troca de gestão.', 'Teachers\' opinions gathered in the "Remoção 2026" survey; not official data, and it may change with a new management team.', 'Opiniones de docentes reunidas en el relevamiento "Remoção 2026"; no es un dato oficial y puede cambiar con una nueva gestión.'],
    'g.muda': ['gestão vai mudar', 'team changing', 'la gestión cambiará'],
    'g.h.bom': ['sim', 'yes', 'sí'], 'g.h.medio': ['em parte', 'partly', 'en parte'], 'g.h.ruim': ['não', 'no', 'no'],
    'g.a.nao': ['não / raramente', 'no / rarely', 'no / rara vez'], 'g.a.depende': ['depende', 'it depends', 'depende'], 'g.a.sim': ['sim', 'yes', 'sí'],
    'g.f.nao': ['não, é imparcial', 'no, even-handed', 'no, es imparcial'], 'g.f.depende': ['depende', 'it depends', 'depende'], 'g.f.sim': ['sim', 'yes', 'sí'],

    // right panel
    'ind': ['Indicadores', 'Indicators', 'Indicadores'],
    'ind.city': ['São Bernardo do Campo · rede municipal', 'São Bernardo do Campo · municipal network', 'São Bernardo do Campo · red municipal'],
    'ind.alfa': ['Crianças alfabetizadas', 'Literate children', 'Niños alfabetizados'],
    'ind.alfa.d': ['{m} matrículas no 2º ano do Ensino Fundamental · taxa de participação {p}', '{m} enrolments in grade 2 · participation rate {p}', '{m} matrículas en 2º año · tasa de participación {p}'],
    'ind.meta': ['Meta', 'Target', 'Meta'],
    'ind.ideb': ['Ideb · anos iniciais', 'Ideb · early years', 'Ideb · años iniciales'],
    'ind.ideb.d': ['nota padronizada × rendimento = Ideb', 'standardised score × pass rate = Ideb', 'nota estandarizada × rendimiento = Ideb'],
    'ind.sel': ['Nas escolas filtradas', 'In the filtered schools', 'En las escuelas filtradas'],
    'k.schools': ['Escolas', 'Schools', 'Escuelas'], 'k.teachers': ['Professores', 'Teachers', 'Docentes'], 'k.rooms': ['Salas de aula', 'Classrooms', 'Aulas'],
    'k.integral': ['Tempo integral', 'Full time', 'Jornada completa'], 'k.creche': ['Com creche', 'With day care', 'Con guardería'], 'k.balsa': ['Pós-balsa', 'Beyond ferry', 'Tras el ferry'],
    'k.ideb': ['Ideb médio', 'Mean Ideb', 'Ideb medio'], 'k.prob': ['Chance média', 'Mean chance', 'Probabilidad media'],
    'ind.region': ['Escolas por região', 'Schools by region', 'Escuelas por región'],
    'ind.school': ['Escola selecionada', 'Selected school', 'Escuela seleccionada'],
    'ind.pick': ['Clique numa escola no mapa ou na lista.', 'Click a school on the map or in the list.', 'Haz clic en una escuela en el mapa o en la lista.'],
    'sc.teachers': ['Professores (Censo 2024)', 'Teachers (Census 2024)', 'Docentes (Censo 2024)'],
    'sc.rooms': ['Salas de aula em uso', 'Classrooms in use', 'Aulas en uso'], 'sc.classes': ['Turmas', 'Classes', 'Grupos'], 'sc.students': ['Matrículas', 'Enrolments', 'Matrículas'],
    'sc.integral': ['Matrículas em tempo integral', 'Full-time enrolments', 'Matrículas de jornada completa'],
    'sc.stages': ['Etapas', 'Stages', 'Etapas'],
    'st.creche': ['creche', 'day care', 'guardería'], 'st.pre': ['pré-escola', 'preschool', 'preescolar'], 'st.ai': ['anos iniciais', 'early years', 'años iniciales'], 'st.af': ['anos finais', 'final years', 'años finales'], 'st.eja': ['EJA', 'adult education', 'EJA'],
    'x.inse': ['Inse', 'Inse', 'Inse'],
    'sc.ideb': ['Ideb 2023', 'Ideb 2023', 'Ideb 2023'], 'sc.inse': ['Inse (nível)', 'Inse (level)', 'Inse (nivel)'],
    'sc.dist': ['Distância de casa', 'Distance from home', 'Distancia desde casa'], 'sc.route': ['Ver rota', 'Show route', 'Ver ruta'],
    'sc.prob': ['Chance de vaga', 'Vacancy chance', 'Probabilidad de vacante'],
    'sc.pos': ['Na sua lista: {p}º', 'In your list: #{p}', 'En tu lista: {p}º'],
    'sc.first': ['Pôr em 1º', 'Make it #1', 'Poner en 1º'], 'sc.last': ['Mandar para o fim', 'Send to the end', 'Mandar al final'],
    'yes': ['sim', 'yes', 'sí'], 'no': ['não', 'no', 'no'],
    'min': ['min', 'min', 'min'], 'km': ['km', 'km', 'km'], 'line': ['em linha reta', 'straight line', 'en línea recta'],

    // method
    'how': ['Como a chance de vaga é calculada', 'How the vacancy chance is computed', 'Cómo se calcula la probabilidad de vacante'],
    'how.t': ['Indicador próprio, uma estimativa e não um dado oficial. Vagas esperadas = professores atuais × taxa de rotatividade (8% ao ano, ×1,6 no pós-balsa, ×1,3 no Riacho Grande, ×1,1 em tempo integral). A procura sobe em escolas centrais e de Inse mais alto, e cai no pós-balsa. Chance = 1 − e^(−vagas esperadas ÷ (2,5 × procura)). Com a lista oficial de vagas da Smed, a chance passa a usar as vagas reais.',
      'Our own indicator: an estimate, not official data. Expected openings = current teachers × turnover rate (8% a year, ×1.6 beyond the ferry, ×1.3 in Riacho Grande, ×1.1 in full-time schools). Demand rises in central and higher-Inse schools and falls beyond the ferry. Chance = 1 − e^(−expected openings ÷ (2.5 × demand)). With the official Smed vacancy list, the chance uses the real vacancies.',
      'Indicador propio: una estimación, no un dato oficial. Vacantes esperadas = docentes actuales × tasa de rotación (8% al año, ×1,6 tras el ferry, ×1,3 en Riacho Grande, ×1,1 en jornada completa). La demanda sube en escuelas céntricas y de Inse más alto y baja tras el ferry. Probabilidad = 1 − e^(−vacantes esperadas ÷ (2,5 × demanda)). Con la lista oficial de la Smed se usan las vacantes reales.'],
    'src': ['Fontes: INEP (Censo Escolar 2024, Ideb 2023, Inse/Saeb), IBGE (Censo 2022 por setor censitário), Azure Maps (endereços e rotas), relatos de professores sobre gestão e HTPC (levantamento Remoção 2026, não oficial). Projeto pessoal, sem vínculo com a Prefeitura.', 'Sources: INEP (School Census 2024, Ideb 2023, Inse/Saeb), IBGE (Census 2022 by tract), Azure Maps (addresses and routes), teachers’ reports on management and HTPC (Remoção 2026 survey, unofficial). Personal project, not affiliated with the City.', 'Fuentes: INEP (Censo Escolar 2024, Ideb 2023, Inse/Saeb), IBGE (Censo 2022 por sector), Azure Maps (direcciones y rutas), relatos de docentes sobre gestión y HTPC (relevamiento Remoção 2026, no oficial). Proyecto personal, sin vínculo con la Alcaldía.'],

    // excel
    'x.sheet': ['Minha lista', 'My list', 'Mi lista'], 'x.crit': ['Critérios', 'Criteria', 'Criterios'], 'x.meth': ['Metodologia', 'Methodology', 'Metodología'],
    'x.order': ['Ordem', 'Rank', 'Orden'], 'x.code': ['Código INEP', 'INEP code', 'Código INEP'], 'x.school': ['Escola', 'School', 'Escuela'], 'x.region': ['Região', 'Region', 'Región'],
    'x.bairro': ['Bairro', 'Neighbourhood', 'Barrio'], 'x.addr': ['Endereço', 'Address', 'Dirección'], 'x.km': ['Distância (km)', 'Distance (km)', 'Distancia (km)'], 'x.minutes': ['Tempo de carro (min)', 'Driving time (min)', 'Tiempo en auto (min)'],
    'x.prob': ['Chance de vaga (%)', 'Vacancy chance (%)', 'Probabilidad de vacante (%)'], 'x.probsrc': ['Base da chance', 'Chance basis', 'Base de la probabilidad'], 'x.est': ['estimada', 'estimated', 'estimada'], 'x.off': ['vagas oficiais', 'official vacancies', 'vacantes oficiales'],
    'x.match': ['Atende aos filtros', 'Matches filters', 'Cumple los filtros'], 'x.note': ['Observação da IA', 'AI note', 'Nota de la IA'],
    'x.made': ['Gerada em {d} no mapa de remoção de professores de São Bernardo do Campo.', 'Generated on {d} with the São Bernardo do Campo teacher-transfer map.', 'Generada el {d} con el mapa de traslado de docentes de São Bernardo do Campo.'],
    'x.check': ['Confira a lista com o edital/portaria oficial antes de enviar à Secretaria de Educação.', 'Check the list against the official ordinance before sending it to the Education Department.', 'Verifica la lista con la ordenanza oficial antes de enviarla a la Secretaría de Educación.'],
    'x.home': ['Endereço de referência', 'Reference address', 'Dirección de referencia'], 'x.filters': ['Filtros', 'Filters', 'Filtros'], 'x.weights': ['Pesos', 'Weights', 'Pesos'], 'x.ai': ['Resumo da IA', 'AI summary', 'Resumen de la IA'],
    'leg.regions': ['Regiões oficiais da Secretaria de Educação', 'Official Education Department regions', 'Regiones oficiales de la Secretaría de Educación'],
    'm.regions': ['Limites das regiões', 'Region borders', 'Límites de las regiones'],
    'region.7': ['Centro', 'Centre', 'Centro'], 'region.28': ['Pós Balsa', 'Beyond the ferry', 'Tras el ferry'],
    'region.': ['Sem região', 'No region', 'Sin región']
  };

  function t(k, vars) {
    var e = D[k]; var s = e ? (e[IX] || e[0]) : k;
    if (vars) Object.keys(vars).forEach(function (v) { s = s.split('{' + v + '}').join(vars[v]); });
    return s;
  }
  // Names of the 28 school regions as the Education Department (SMED) map writes them (abbreviations only spaced
  // out); proper nouns, so only the generic ones have translations above. Labels read "7 · Centro".
  var REGION_NAMES = ['', 'Taboão', 'Rudge Ramos', 'Paulicéia', 'Jordanópolis', 'Planalto', 'Santo Inácio', 'Centro', 'V. Euclides/V. Marlene',
    'Farina/Pq. S. Bern./Alto Ind.', 'Baeta Neves', 'Ferrazópolis', 'S. Pedro/Esper./Iraj.', 'Demarchi', 'T. Nova/N. S. Fátima', 'Alves Dias',
    'Cooperativa', 'Assunção/Lavínia/V. Euro', 'Ipê/Detroit/Divin.', 'Thelma/Claudia', 'Alvarenga/Esmeralda', 'Jd. Orquídeas', 'Repre./Los Ang./Imig.',
    'Batistini', 'Jd. Silvina', 'Pq. Selecta', 'Estoril/Riacho/Finco', 'Areião', 'Pós Balsa'];
  function region(r) {
    var n = parseInt(r, 10);
    if (!(n >= 1 && n < REGION_NAMES.length)) return D['region.' + (r || '')] ? t('region.' + (r || '')) : r;
    return n + ' · ' + (D['region.' + n] ? t('region.' + n) : REGION_NAMES[n]);
  }
  function set(l) {
    if (LANGS.indexOf(l) < 0 || l === lang) return;
    try { root.localStorage.setItem('lang', l); } catch (e) { /* no storage */ }
    var u = new URL(root.location.href); u.searchParams.set('lang', l); root.location.replace(u.toString());
  }
  function apply(scope) {
    (scope || document).querySelectorAll('[data-t]').forEach(function (el) { el.textContent = t(el.getAttribute('data-t')); });
    (scope || document).querySelectorAll('[data-t-ph]').forEach(function (el) { el.setAttribute('placeholder', t(el.getAttribute('data-t-ph'))); });
    (scope || document).querySelectorAll('[data-t-title]').forEach(function (el) { el.setAttribute('title', t(el.getAttribute('data-t-title'))); el.setAttribute('aria-label', t(el.getAttribute('data-t-title'))); });
  }
  root.RI = { lang: lang, LANGS: LANGS, locale: LOCALE[lang], t: t, region: region, set: set, apply: apply };
})(window);
