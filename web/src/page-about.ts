import { renderHeader, renderHtmlDocument } from './shared'

export function renderAboutPage(lang: 'ru' | 'en' = 'ru'): string {
  const isEn = lang === 'en'

  const t = {
    pageTitle:   isEn ? 'About — Loiter: Bratislava'                         : 'О проекте — Loiter: Bratislava',
    h1:          isEn ? 'About'                                          : 'О проекте',
    intro1:      isEn
      ? 'Loiter: Bratislava is an interactive encyclopaedia for exploring the city: architecture, history, castles, museums, parks, culture, and specific places worth seeing with your own eyes.'
      : 'Loiter: Bratislava — интерактивная энциклопедия для исследования города: архитектура, история, замки, музеи, парки, культура и конкретные места, которые стоит увидеть своими глазами.',
    intro2:      isEn
      ? 'The project is personal and does not claim completeness or academic rigour. The choice of topics, places, and materials is subjective and reflects the author\'s own interests.'
      : 'Проект ведётся в личных целях и не претендует на полноту или академическую строгость. Выбор тем, мест и материалов субъективен и отражает личные интересы автора.',
    note:        isEn
      ? 'A language model (LLM) is used to process and structure material. Although all information is drawn from open sources, errors of interpretation or inaccuracies are possible. If you notice a mistake — it is probably there.'
      : 'При обработке и структурировании материалов используется языковая модель (LLM). Несмотря на то что все сведения берутся из открытых источников, ошибки интерпретации или неточности возможны. Если вы заметили ошибку — она там, скорее всего, есть.',
    support:     isEn ? 'Support the project:'                           : 'Поддержать проект:',
    h2:          isEn ? 'Sources'                                        : 'Источники',
    sourceIntro: isEn ? 'Open resources used as sources:'                : 'Открытые ресурсы, использованные как источники:',
    images:      isEn
      ? 'Photographs on place pages are taken from the open sources listed below. Copyright on images belongs to their respective owners. If you are a rights holder and wish to request removal of an image, please write to <a href="mailto:loiter.traveler@gmail.com">loiter.traveler@gmail.com</a>.'
      : 'Фотографии на страницах объектов взяты из открытых источников, перечисленных ниже. Авторские права на изображения принадлежат их правообладателям. Если вы правообладатель и хотите запросить удаление изображения, напишите на <a href="mailto:loiter.traveler@gmail.com">loiter.traveler@gmail.com</a>.',
  }

  // Seed list — extend thematically as sources are ingested
  // (tourism portals → Wikipedia → official sites → museums → publications → blogs).
  const descs: Record<string, string> = isEn ? {
    'sk.wikipedia.org':   'Slovak Wikipedia',
    'en.wikipedia.org':   'English Wikipedia',
    'hu.wikipedia.org':   'Hungarian Wikipedia',
    'cs.wikipedia.org':   'Czech Wikipedia',
    'commons.wikimedia.org': 'Wikimedia Commons',
    'visitbratislava.com': 'Official tourism portal',
    'welcometobratislava.eu': 'Independent Bratislava guide',
    'bratislava.sk':      'Official website of the city of Bratislava',
    'staremesto.sk':      'Official website of the Staré Mesto borough',
    'register-architektury.sk': 'Register of modern Slovak architecture',
    'muop.eu':            'City Institute for Monument Protection',
    'muzeum.sk':          'Directory of Slovak museums',
    'bratislavskenoviny.sk': 'Bratislava city newspaper',
    'bratislavaden.sk':   'Bratislava online news site',
    'sme.sk':             'Slovak daily, Bratislava section',
    'pozsonyikifli.sk':   'Local-history journal about Bratislava',
    'divadelneprechadzky.theatre.sk': 'Theatre walks project of the Theatre Institute',
    'umeniemesta.sk':     'Database of art in public space',
    'mur3.webnode.sk':    'Website of the documentary «Múr»',
    'fluidumfilm.sk':     'Fluidum Film documentary studio',
    'bratislavastory.com': 'Blog of Bratislava city stories',
    'citylife.sk':        'Bratislava events guide',
    'vopz.sk':            'Open Parks and Gardens Weekend portal',
    'fotorado.sk':        'Photo blog about Slovakia',
    'parallaxaview.com':  'Travel and architecture photo blog',
    'vlaky.net':          'Railway community portal',
    'atlasobscura.com':   'Atlas of the world\'s hidden wonders',
    'muzeum.racan.sk':    'Rača local-history museum society',
    'kriz.epocha.sk':     'Catalogue of Slovakia\'s sacral monuments',
    'pam.epocha.sk':      'Catalogue of Slovakia\'s memorials',
    'doew.at':            'Documentation Centre of Austrian Resistance',
    'petrzalka.sk':       'Official website of the Petržalka borough',
    'beliana.sav.sk':     'Slovak general encyclopedia (SAV)',
    'slovakia.travel':    'Official tourism portal of Slovakia',
    'bratislavaguide.com': 'Bratislava city guide',
    'bainfo.sk':          'Catalogue of Bratislava-region sights',
    'slovago.sk':         'Slovak trips and experiences portal',
    'svu.sk':             'Slovak Union of Visual Arts',
    'peme.sk':            'Sculptor Peter Mészároš\'s site',
    'galeria19.sk':       'Galéria 19 contemporary art gallery',
    'webumenia.sk':       'Online collections of Slovak galleries',
    'romanfecikgallery.sk': 'Roman Fecik Gallery, Bratislava',
    'gib-bratislava.eu':  'Bratislava\'s general investor (city construction authority)',
    'kastielcunovo.sk':   'Čunovo Ecocentre (Bratislava Region)',
    'cor.europa.eu':      'European Committee of the Regions',
    'vypadni.sk':         'Slovak trip-ideas portal',
    'dubravka.sk':        'Official website of the Dúbravka borough',
    'bratislava.dnes24.sk': 'Bratislava news portal',
    'bratislavak.sk':     'Bratislava regional news site',
    'mileticka.com':      'Miletičova market website',
    'mileticka.sk':       'Salesian parish on Miletičova',
    'sustava.sk':         'Solar system model in Bratislava',
    'app.geology.sk':     'Decorative stones atlas (State Geological Institute)',
    'opive.sk':           'Slovak beer magazine',
    'balove.sk':          'Bratislava photo-stories blog',
    'yimba.sk':           'Bratislava development and architecture magazine',
    'asb.sk':             'Slovak architecture and construction magazine',
    'podnavylet.sk':      'Slovak trip-ideas portal',
    'storymaps.arcgis.com': 'ArcGIS StoryMaps platform',
    'velkykostol.sk':     'Lutheran congregation of Bratislava Staré Mesto',
    'stuba.sk':           'Slovak University of Technology in Bratislava',
    'novacvernovka.eu':   'Nová Cvernovka cultural and creative centre',
    'dobremesto.gov.sk':  'State portal on urban regeneration',
    'amazingarchitecture.com': 'International architecture project magazine',
    'krizom-krazom.online': 'Catalogue of Slovak monuments and sights',
    'archinfo.sk':        'Slovak architecture database and magazine',
    'zsceska.sk':         'Website of the school on Česká street',
    'vajnory.sk':                     'Official website of the Vajnory borough',
  } : {
    'sk.wikipedia.org':   'Словацкая Википедия',
    'en.wikipedia.org':   'Английская Википедия',
    'hu.wikipedia.org':   'Венгерская Википедия',
    'cs.wikipedia.org':   'Чешская Википедия',
    'commons.wikimedia.org': 'Викисклад',
    'visitbratislava.com': 'Официальный туристический портал',
    'welcometobratislava.eu': 'Независимый путеводитель по Братиславе',
    'bratislava.sk':      'Официальный сайт города Братислава',
    'staremesto.sk':      'Официальный сайт городской части Старе-Место',
    'register-architektury.sk': 'Реестр современной словацкой архитектуры',
    'muop.eu':            'Городской институт охраны памятников',
    'muzeum.sk':          'Каталог музеев Словакии',
    'bratislavskenoviny.sk': 'Городская газета Братиславы',
    'bratislavaden.sk':   'Городское онлайн-издание Братиславы',
    'sme.sk':             'Словацкая газета, братиславская рубрика',
    'pozsonyikifli.sk':   'Краеведческий журнал о Братиславе',
    'divadelneprechadzky.theatre.sk': 'Театральные прогулки Театрального института',
    'umeniemesta.sk':     'База данных искусства в общественном пространстве',
    'mur3.webnode.sk':    'Сайт документального фильма «Múr»',
    'fluidumfilm.sk':     'Документальная студия Fluidum Film',
    'bratislavastory.com': 'Блог городских историй Братиславы',
    'citylife.sk':        'Афиша событий Братиславы',
    'vopz.sk':            'Портал «Викенда открытых парков и садов»',
    'fotorado.sk':        'Фотоблог о Словакии',
    'parallaxaview.com':  'Фотоблог о путешествиях и архитектуре',
    'vlaky.net':          'Железнодорожный портал',
    'atlasobscura.com':   'Атлас скрытых чудес мира',
    'muzeum.racan.sk':    'Рачанское музейное общество',
    'kriz.epocha.sk':     'Каталог сакральных памятников Словакии',
    'pam.epocha.sk':      'Каталог мемориалов Словакии',
    'doew.at':            'Архив документации австрийского Сопротивления',
    'petrzalka.sk':       'Официальный сайт городской части Петржалка',
    'beliana.sav.sk':     'Словацкая универсальная энциклопедия (САН)',
    'slovakia.travel':    'Официальный туристический портал Словакии',
    'bratislavaguide.com': 'Путеводитель по Братиславе',
    'bainfo.sk':          'Каталог достопримечательностей Братиславы и окрестностей',
    'slovago.sk':         'Портал поездок по Словакии',
    'svu.sk':             'Словацкий союз художников',
    'peme.sk':            'Сайт скульптора Петера Месароша',
    'galeria19.sk':       'Галерея современного искусства Galéria 19',
    'webumenia.sk':       'Собрания словацких галерей онлайн',
    'romanfecikgallery.sk': 'Галерея Романа Фецика в Братиславе',
    'gib-bratislava.eu':  'Генеральный инвестор Братиславы (городская строительная организация)',
    'kastielcunovo.sk':   'Экоцентр Чуново (Братиславский край)',
    'cor.europa.eu':      'Европейский комитет регионов',
    'vypadni.sk':         'Портал идей для прогулок по Словакии',
    'dubravka.sk':        'Официальный сайт городской части Дубравка',
    'bratislava.dnes24.sk': 'Новостной портал Братиславы',
    'bratislavak.sk':     'Региональное новостное издание Братиславы',
    'mileticka.com':      'Сайт рынка Милетичова',
    'mileticka.sk':       'Салезианский приход на Милетичовой',
    'sustava.sk':         'Модель Солнечной системы в Братиславе',
    'app.geology.sk':     'Атлас декоративных камней (Государственный геологический институт)',
    'opive.sk':           'Словацкий пивной журнал',
    'balove.sk':          'Блог фотоисторий о Братиславе',
    'yimba.sk':           'Журнал о девелопменте и архитектуре Братиславы',
    'asb.sk':             'Словацкий журнал об архитектуре и строительстве',
    'podnavylet.sk':      'Портал идей для прогулок по Словакии',
    'storymaps.arcgis.com': 'Платформа интерактивных историй ArcGIS',
    'velkykostol.sk':     'Сайт евангелического прихода Старе-Места',
    'stuba.sk':           'Словацкий технический университет в Братиславе',
    'novacvernovka.eu':   'Культурно-креативный центр «Новая Цверновка»',
    'dobremesto.gov.sk':  'Государственный портал об обновлении городских территорий',
    'amazingarchitecture.com': 'Международный журнал архитектурных проектов',
    'krizom-krazom.online': 'Каталог памятников и достопримечательностей Словакии',
    'archinfo.sk':        'База данных и журнал словацкой архитектуры',
    'zsceska.sk':         'Сайт школы на Ческой улице',
    'vajnory.sk':                     'Официальный сайт городской части Вайноры',
  }

  const src = (domain: string) => `
    <li>
      <span class="src-domain">${domain}</span>
      <span class="src-desc">${descs[domain] ?? ''}</span>
    </li>`

  return renderHtmlDocument({
    lang,
    title: t.pageTitle,
    styles: ['/styles/shared.css', '/styles/about.css'],
    body: `${renderHeader('about', { current: lang })}
<div class="page-body">
  <h1>${t.h1}</h1>

  <p>${t.intro1}</p>

  <p>${t.intro2}</p>

  <div class="note">${t.note}</div>

  <div class="support-section">
    <p>${t.support}</p>
    <a href="https://ko-fi.com/bonzatina" class="donate-button">Ko-fi</a>
  </div>

  <h2>${t.h2}</h2>

  <p>${t.sourceIntro}</p>

  <p class="images-note">${t.images}</p>

  <ul class="sources-list">
    ${src('visitbratislava.com')}
    ${src('welcometobratislava.eu')}
    ${src('bratislava.sk')}
    ${src('staremesto.sk')}
    ${src('sk.wikipedia.org')}
    ${src('en.wikipedia.org')}
    ${src('hu.wikipedia.org')}
    ${src('cs.wikipedia.org')}
    ${src('commons.wikimedia.org')}
    ${src('register-architektury.sk')}
    ${src('muop.eu')}
    ${src('muzeum.sk')}
    ${src('bratislavskenoviny.sk')}
    ${src('bratislavaden.sk')}
    ${src('sme.sk')}
    ${src('pozsonyikifli.sk')}
    ${src('umeniemesta.sk')}
    ${src('mur3.webnode.sk')}
    ${src('fluidumfilm.sk')}
    ${src('bratislavastory.com')}
    ${src('citylife.sk')}
    ${src('vopz.sk')}
    ${src('fotorado.sk')}
    ${src('parallaxaview.com')}
    ${src('vlaky.net')}
    ${src('atlasobscura.com')}
    ${src('muzeum.racan.sk')}
    ${src('kriz.epocha.sk')}
    ${src('pam.epocha.sk')}
    ${src('doew.at')}
    ${src('petrzalka.sk')}
    ${src('beliana.sav.sk')}
    ${src('slovakia.travel')}
    ${src('bratislavaguide.com')}
    ${src('bainfo.sk')}
    ${src('slovago.sk')}
    ${src('svu.sk')}
    ${src('peme.sk')}
    ${src('galeria19.sk')}
    ${src('webumenia.sk')}
    ${src('romanfecikgallery.sk')}
    ${src('gib-bratislava.eu')}
    ${src('kastielcunovo.sk')}
    ${src('cor.europa.eu')}
    ${src('vypadni.sk')}
    ${src('dubravka.sk')}
    ${src('bratislava.dnes24.sk')}
    ${src('bratislavak.sk')}
    ${src('mileticka.com')}
    ${src('mileticka.sk')}
    ${src('sustava.sk')}
    ${src('app.geology.sk')}
    ${src('opive.sk')}
    ${src('balove.sk')}
    ${src('yimba.sk')}
    ${src('asb.sk')}
    ${src('podnavylet.sk')}
    ${src('storymaps.arcgis.com')}
    ${src('velkykostol.sk')}
    ${src('stuba.sk')}
    ${src('novacvernovka.eu')}
    ${src('dobremesto.gov.sk')}
    ${src('amazingarchitecture.com')}
    ${src('krizom-krazom.online')}
    ${src('archinfo.sk')}
    ${src('zsceska.sk')}
    ${src('divadelneprechadzky.theatre.sk')}
    ${src('vajnory.sk')}
</ul>
</div>`,
  })
}
