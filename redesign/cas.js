/* « Que fais-tu ici ? » : huit décisions tirées de six accidents réels en montagne. Faits et causes : rapports du BEA, avec nos mots ; les réponses suivent leurs conclusions et le guide DGAC.
   Écran et correction : redesign/examen.js. Ni nom, ni immatriculation. La première réponse de L est la bonne : l'écran les mélange. */
(function () {
  const B = 'https://bea.aero/fileadmin/';
  const C = [
    ['Col de Vars, 2014', 'documents/docspa/2014/f-sq140609/pdf/f-sq140609.pdf',
      'Tu remets les gaz à Barcelonnette et tu continues vers le col de Vars, à environ 6900 ft. Tu es stable à 6000 ft. Que fais-tu ?',
      ['Je monte dans la vallée large, et je pars vers le col une fois à 7900 ft', 'Je pars vers le col et je monte en route', 'Je garde 6000 ft et je décide en voyant le col'],
      'Le pilote a vu trop tard qu\'il était trop bas : ni le col ni le demi-tour ne passaient plus. Prends l\'altitude avant de t\'engager, avec 1000 ft de marge, 2000 ft s\'il y a du vent.'],
    ['Col de Vars, 2014', 'documents/docspa/2014/f-sq140609/pdf/f-sq140609.pdf',
      'Une ligne de crêtes remplace l\'horizon devant toi. Tu montes. Que surveilles-tu d\'abord ?',
      ['Ma vitesse, au badin', 'Le haut du capot par rapport à la crête', 'Le variomètre, pour monter le plus vite possible'],
      'Une crête prise pour l\'horizon fait cabrer de plus en plus : la vitesse baisse, la montée aussi, jusqu\'au décrochage.'],
    ['Mont-Cenis, 2017', 'uploads/tx_elydbrapports/BEA2017-0451_septembre_2019.pdf',
      'Des nuages te font redescendre à 5000 ft. La vallée devant toi monte vers un col à 6800 ft. Tu es à son entrée. Que fais-tu ?',
      ['Demi-tour ici, à l\'entrée de la vallée', 'J\'entre, et je ferai demi-tour si les nuages descendent', 'J\'entre au milieu de la vallée, sous les nuages'],
      'Dans la vallée, le demi-tour était devenu impossible, et l\'avion a décroché en l\'essayant. N\'entre dans une vallée qui monte que si tu es sûr de pouvoir y faire demi-tour.'],
    ['Larche, 2019', 'uploads/tx_elydbrapports/BEA2019-0456.pdf',
      'Quatre avions tournent au-dessus d\'un village pour prendre de l\'altitude. Le premier part dans une vallée. Que fais-tu ?',
      ['Je vérifie mon cap et la carte avant d\'entrer', 'Je le suis, c\'est lui qui mène', 'J\'entre, je reconnaîtrai la vallée ensuite'],
      'Ils sont partis vers l\'est au lieu du sud-est, et personne ne l\'a vu tout de suite. Après des cercles, reprends toujours ton cap avant d\'entrer dans une vallée.'],
    ['Pas de la Coche, 2020', 'user_upload/BEA2020-0405.pdf',
      'Tu es dans une vallée, sous le col qui la ferme. L\'avion monte de moins en moins et la vitesse baisse. Que fais-tu ?',
      ['Je baisse le nez pour garder ma vitesse, et je fais demi-tour tant qu\'il y a la place', 'Je tire un peu plus, le col est proche', 'Je continue ainsi : je verrai au col'],
      'L\'avion volait sans doute au second régime : plus on cabre, moins il monte. Le contrôle a été perdu dans un demi-tour commencé trop tard, au fond de la vallée.'],
    ['Pas de la Coche, 2020', 'user_upload/BEA2020-0405.pdf',
      'En montée, chauffage ouvert, un passager a mal à la tête et toi aussi. Que fais-tu ?',
      ['Je coupe le chauffage, j\'ouvre l\'air extérieur, et je me pose au plus vite', 'Je finis la montée, c\'est l\'altitude', 'J\'augmente le chauffage, c\'est le froid'],
      'Le BEA cite une intoxication au monoxyde de carbone, venue d\'un échappement fissuré, parmi les causes possibles. Ce gaz ne se sent pas. Un détecteur à bord prévient avant les signes.'],
    ['Altiport de Corlier, 2018', 'uploads/tx_elydbrapports/BEA2018-0611.pdf',
      'Tu approches un altiport : 300 m de piste, 15,7 % de pente. Quand commences-tu à descendre ?',
      ['En finale seulement, sans jamais passer sous le seuil', 'Dès l\'étape de base, comme sur un terrain plat', 'Tôt, pour arriver bas et toucher au début de la piste'],
      'Descendre dès l\'étape de base mettait l\'avion trop bas, et il a touché le talus avant la piste. Un altiport demande la qualification montagne, ou l\'autorisation propre à ce terrain.'],
    ['Luchon, 2022', 'user_upload/F-HACQ.pdf',
      'Tu te poses face au sud à Luchon, devant la montagne. Que décides-tu avant la finale ?',
      ['Un point, encore haut, après lequel je ne remets plus les gaz', 'Je remettrai les gaz au seuil si je suis trop haut', 'Je garderai les volets sortis pour remonter plus vite'],
      'La remise de gaz a été faite trop tard, tous volets sortis, face au relief : l\'avion a décroché. Sur la VAC, ce sens est réservé aux cas d\'extrême nécessité : relis-la avant d\'y aller.'],
  ];
  const u = (s) => s.replace(/(\d) (?=(?:ft|m|%)( |\.|,|$))/g, '$1\u00a0'), Q = C.map(([theme, url, q, [...L], dit]) => ({ theme, t: 'choix', q: u(q), v: u(L[0]), L: L.map(u), dit: u(dit), url: B + url }));
  console.assert(Q.length === 8 && Q.every((q) => q.L.length === 3 && new Set(q.L).size === 3 && q.dit), 'cas : une bonne réponse sur trois');
  window.AWW_cas = (z) => window.AWW_examen(z, null, { Q, titre: 'Que fais-tu ici ?', txt: `${Q.length} décisions tirées de six accidents réels en montagne, d'après les rapports du BEA. Une seule réponse est la plus sûre.`, bien: 'Tout est juste. Reste prudent : en vol, le temps manque pour réfléchir.' });
})();
