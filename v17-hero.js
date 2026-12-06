/* ==========================================================================
   Новогодний первый экран V17 — поведение
   --------------------------------------------------------------------------
   Здесь три независимые части:

   1. Мешок. Перенос анимации из утверждённого эталона hero-reference.html
      без изменения механики: те же пять картинок, тот же render(), та же
      последовательность «коробка поднимается изнутри → золотая пыль →
      мягкое оседание». Canvas заменяет ТОЛЬКО область мешка с макета.

   2. Счётчик. Готов к реальным данным: настоящий остаток приходит снаружи
      через window.SandowSanta.setStock(). Пока источники не подключены,
      число не уменьшается само — никаких выдуманных продаж.

   3. Форма. Настоящая форма Tilda (rec2478331411) переносится в первый экран
      как есть: маска телефона, проверки, отправка в CRM и события аналитики
      остаются родные. Мы только раскладываем поля по координатам макета и
      не даём отправить заявку, пока человек не заполнил обязательное.
   ========================================================================== */
(function () {
  'use strict';

  var КОРЕНЬ = document.getElementById('sdv17Hero');
  if (!КОРЕНЬ) return;

  /* ---------------------------------------------------------------- настройки */
  var НАСТРОЙКИ = {
    /* Стартовый запас кампании. Владелец подтверждает 88 подарков. */
    старт: 88,
    /* Адрес, отдающий реальный остаток. Пока null — реальных данных нет:
       poll не запускается, счётчик стоит на стартовом числе. */
    адресОстатка: null,
    /* Разброс опроса, миллисекунды (15–30 секунд, как в задании). */
    опросОт: 15000,
    опросДо: 30000,
    /* Сколько ждём ответа формы Tilda, прежде чем считать, что связи нет. */
    ждатьОтвета: 12000
  };

  var ССЫЛКИ = {
    хаб: КОРЕНЬ.getAttribute('data-hub') || '/baza',
    telegram: КОРЕНЬ.getAttribute('data-telegram') || 'https://t.me/sandowclub_bot',
    max: КОРЕНЬ.getAttribute('data-max') || ''
  };

  /* ------------------------------------------------------------------ счётчик */
  var цифра = КОРЕНЬ.querySelector('[data-role="count"]');
  var слово = КОРЕНЬ.querySelector('[data-role="count-word"]');
  var остаток = НАСТРОЙКИ.старт;
  var последнееСерверное = null;

  function склонение(n) {
    var сотня = n % 100;
    var конец = n % 10;
    if (сотня >= 11 && сотня <= 14) return 'подарков';
    if (конец === 1) return 'подарок';
    if (конец >= 2 && конец <= 4) return 'подарка';
    return 'подарков';
  }

  function показатьОстаток() {
    if (!цифра) return;
    if (остаток <= 0) {
      цифра.textContent = 'Подарки закончились';
      цифра.classList.add('is-empty');
      if (слово) слово.textContent = '';
      КОРЕНЬ.setAttribute('data-sold-out', 'true');
      return;
    }
    цифра.classList.remove('is-empty');
    КОРЕНЬ.removeAttribute('data-sold-out');
    цифра.textContent = String(остаток);
    if (слово) слово.textContent = склонение(остаток);
  }

  function подпрыгнуть() {
    if (!цифра) return;
    цифра.classList.remove('is-bump');
    void цифра.offsetWidth;
    цифра.classList.add('is-bump');
  }

  /* --------------------------------------------------------------- подсказка */
  var подсказка = КОРЕНЬ.querySelector('[data-role="hint"]');
  var таймерПодсказки = null;

  function сказать(текст, мс) {
    if (!подсказка) return;
    подсказка.textContent = текст;
    подсказка.classList.add('is-shown');
    clearTimeout(таймерПодсказки);
    таймерПодсказки = setTimeout(function () {
      подсказка.classList.remove('is-shown');
    }, мс || 2600);
  }

  /* ------------------------------------------------------------------- мешок */
  /* Папка с графикой задаётся атрибутом data-assets: на тестовой сборке это
     локальная папка, на боевом сайте — адрес картинок в хранилище Тильды. */
  var ПАПКА = КОРЕНЬ.getAttribute('data-assets') || 'assets/';
  if (ПАПКА && ПАПКА.slice(-1) !== '/') ПАПКА += '/';

  var КАРТИНКИ = [
    ПАПКА + 'bag-background.png',
    ПАПКА + 'bag-back.png',
    ПАПКА + 'bag-front.png',
    ПАПКА + 'gift-a.png',
    ПАПКА + 'gift-b.png'
  ];

  var холст = КОРЕНЬ.querySelector('canvas');
  var область = КОРЕНЬ.querySelector('[data-role="bag"]');
  var картинки = КАРТИНКИ.map(function (путь) {
    var img = new Image();
    img.src = путь;
    return img;
  });
  var графикаГотова = Promise.all(картинки.map(function (img) {
    return img.decode ? img.decode().catch(function () {}) : Promise.resolve();
  }));

  var ctx = холст ? холст.getContext('2d') : null;
  var стартовые = [
    { type: 3, w: 65, a: -0.22, flip: false },
    { type: 4, w: 74, a: 0.04, flip: false },
    { type: 3, w: 62, a: 0.24, flip: true }
  ];
  var места = стартовые.map(function (x) { return Object.assign({}, x); });
  var позиции = [103, 148, 207];

  function сгладить(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }

  /* Перенос из эталона: рисуем коробку с учётом поворота и отражения. */
  function подарок(obj, x, y, angle, alpha) {
    var im = картинки[obj.type];
    if (!im || !im.width) return;
    var h = obj.w * im.height / im.width;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(obj.flip ? -1 : 1, 1);
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.drawImage(im, -obj.w / 2, -h / 2, obj.w, h);
    ctx.restore();
  }

  /* Перенос из эталона: кадр мешка. remaining меняет «осевший» край мешка,
     t — прогресс текущей анимации, slot — какое отделение работает. */
  function кадр(t, slot, замена, всего) {
    if (!ctx) return;
    t = t || 0;
    slot = slot === undefined ? -1 : slot;
    var сейчас = всего === undefined ? остаток : всего;

    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 295, 230);
    ctx.drawImage(картинки[0], 0, 0, 295, 230);

    var запас = НАСТРОЙКИ.старт;
    var оседание = 4.55 * Math.max(0, Math.min(1, (запас - сейчас) / Math.max(1, запас)));
    var отклик = slot < 0 ? 0 : Math.sin(Math.PI * сгладить(t)) * 2.4;
    var by = 46 + оседание + отклик;
    var bh = 151 - оседание - отклик;

    ctx.drawImage(картинки[1], 27, by, 241, bh);

    var gy = by + 22;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(295, 0);
    ctx.lineTo(295, by - 16);
    ctx.lineTo(238, by + 10);
    ctx.lineTo(222, by + 36);
    ctx.lineTo(208, by + 58);
    ctx.lineTo(87, by + 58);
    ctx.lineTo(73, by + 36);
    ctx.lineTo(57, by + 10);
    ctx.lineTo(0, by - 16);
    ctx.closePath();
    ctx.clip();

    for (var i = 0; i < 3; i++) {
      var obj = места[i];
      var x = позиции[i];
      if (i !== slot) {
        var дрожь = slot < 0 ? 0 : Math.sin(t * 12) * Math.sin(Math.PI * t) * 1.8;
        подарок(obj, x + дрожь, gy + (i === 1 ? -5 : 2) + дрожь * 0.5, obj.a + дрожь * 0.02);
        continue;
      }
      var подъём = сгладить(t / 0.46);
      var угасание = 1 - сгладить((t - 0.48) / 0.25);
      var fx = x + (slot === 0 ? 14 * сгладить(t / 0.16)
        : slot === 2 ? -12 * сгладить(t / 0.16) : 0) * (1 - сгладить((t - 0.35) / 0.35));
      var fy = gy + (i === 1 ? -5 : 2) - 43 * (slot === 0 ? сгладить((t - 0.12) / 0.34) : подъём);
      подарок(obj, fx, fy, obj.a + (slot - 1) * 0.18 * подъём, угасание);
      if (t > 0.48) {
        var восход = сгладить((t - 0.48) / 0.43);
        подарок(замена, x, gy + 45 * (1 - восход) + (i === 1 ? -5 : 2), замена.a);
      }
    }
    ctx.restore();

    ctx.drawImage(картинки[2], 27, by, 241, bh);

    /* Левый бархатный край — оригинальный растр, а не нарисованное подобие. */
    ctx.save();
    ctx.translate(27, by);
    ctx.scale(241 / 393, bh / 341);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(112, 0);
    ctx.lineTo(112, 30);
    ctx.bezierCurveTo(95, 35, 74, 44, 66, 59);
    ctx.bezierCurveTo(60, 70, 72, 81, 91, 91);
    ctx.lineTo(120, 105);
    ctx.lineTo(120, 150);
    ctx.lineTo(0, 150);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(картинки[1], 0, 0);
    ctx.restore();

    /* Золотая пыль — только в середине подъёма. */
    if (slot >= 0 && t > 0.48 && t < 0.94) {
      var u = (t - 0.48) / 0.46;
      var px = позиции[slot];
      var py = gy - 43;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (var j = 0; j < 90; j++) {
        var угол = j * 2.39996;
        var r = (8 + (j % 17) * 2.1) * u;
        ctx.globalAlpha = Math.sin(Math.PI * u) * (0.35 + (j % 7) * 0.09);
        ctx.fillStyle = j % 3 ? '#e7ac45' : '#fff1c5';
        ctx.beginPath();
        ctx.arc(px + Math.cos(угол) * r,
          Math.max(7, py + Math.sin(угол) * r + u * 12),
          0.35 + (j % 4) * 0.26, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ---------------------------------------------------- проигрывание анимации */
  var занято = false;
  var эпоха = 0;
  var последнееМесто = -1;
  var очередь = null;          /* последнее известное серверное значение */
  var очищено = false;

  function безДвижения() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function проиграть(место) {
    return new Promise(function (resolve) {
      if (!ctx) { resolve(false); return; }
      графикаГотова.then(function () {
        var old = места[место];
        var замена = {
          type: old.type === 3 ? 4 : 3,
          w: место === 1 ? 70 : 61,
          a: old.a + (old.a > 0 ? -0.12 : 0.12),
          flip: !old.flip
        };
        if (область) область.style.display = 'block';

        if (безДвижения()) {
          места[место] = замена;
          кадр(0, -1, null, остаток);
          resolve(true);
          return;
        }

        var старт = performance.now();
        var длительность = 2350;
        function шаг(now) {
          var t = Math.min(1, (now - старт) / длительность);
          кадр(t, место, замена, остаток);
          if (t < 1) requestAnimationFrame(шаг);
          else { места[место] = замена; кадр(0, -1, null, остаток); resolve(true); }
        }
        requestAnimationFrame(шаг);
      });
    });
  }

  /* Одна выдача: коробка выходит из мешка ровно один раз. */
  function выдать(место) {
    if (занято) return Promise.resolve(false);
    занято = true;
    var номер = ++эпоха;
    var choice = место === undefined || место === null
      ? (последнееМесто + 1) % 3 : место;
    последнееМесто = choice;
    return проиграть(choice).then(function (ok) {
      if (номер === эпоха) занято = false;
      return ok;
    });
  }

  /* Обновление остатка: снаружи приходит только подтверждённое сервером
     значение. Дубликаты и устаревшие ответы отбрасываем, но НЕ теряем
     обновление, пришедшее во время анимации, — оно запоминается в очереди. */
  function обновитьСчётчик() {
    показатьОстаток();
    подпрыгнуть();
    кадр(0, -1, null, остаток);
  }

  function применитьОстаток(значение) {
    if (!Number.isInteger(значение) || значение < 0) return Promise.resolve(false);
    /* Повтор того же числа — не новость: отбрасываем, чтобы не мигать. */
    if (последнееСерверное === значение) return Promise.resolve(false);
    последнееСерверное = значение;
    /* Новое значение всегда главнее: то, что стояло в очереди, устарело. */
    очередь = значение;
    return досчитать();
  }

  /* Досчитываем до последнего подтверждённого значения. Если разом пришло
     несколько выдач, гонять анимацию на каждую нельзя — один показ и сразу
     правильное число; если одна — честная анимация на одну коробку. */
  function досчитать() {
    if (занято) return Promise.resolve(false);
    if (очередь === null) return Promise.resolve(true);

    var цель = очередь;
    if (цель >= остаток) {
      остаток = цель;
      очередь = null;
      обновитьСчётчик();
      return Promise.resolve(true);
    }

    var сразу = (остаток - цель) > 1;
    return выдать(null).then(function () {
      if (очередь === null) return true;
      if (сразу) {
        остаток = очередь;
        очередь = null;
      } else {
        остаток = Math.max(0, остаток - 1);
        if (остаток <= очередь) очередь = null;
      }
      обновитьСчётчик();
      return досчитать();
    });
  }

  /* ------------------------------------------------------------- заявка/форма */
  var формаЗапись = null;
  var отправляется = false;

  function найтиФорму() {
    return document.getElementById('rec2478331411');
  }

  function поля() {
    var rec = найтиФорму();
    if (!rec) return null;
    return {
      rec: rec,
      имя: rec.querySelector('input[name="Name"]'),
      телефон: rec.querySelector('input[name="Phone"]'),
      согласие: rec.querySelector('input[name="Checkbox"]'),
      кнопка: rec.querySelector('.t-submit')
    };
  }

  function цифры(значение) {
    return (значение || '').replace(/\D/g, '');
  }

  function проверитьФорму(п) {
    if (!п) return { ок: false, поле: null, текст: 'Форма заявки не найдена на странице.' };
    if (!п.имя || п.имя.value.trim().length < 2) {
      return { ок: false, поле: п.имя, текст: 'Напишите, как к вам обращаться.' };
    }
    if (!п.телефон || цифры(п.телефон.value).length < 10) {
      return { ок: false, поле: п.телефон, текст: 'Оставьте номер телефона — перезвоним.' };
    }
    if (!п.согласие || !п.согласие.checked) {
      return { ок: false, поле: п.согласие, текст: 'Нужно согласие на обработку персональных данных.' };
    }
    return { ок: true };
  }

  function подсветить(элемент) {
    if (!элемент) return;
    var мишень = элемент.closest ? (элемент.closest('.t-input-block') || элемент) : элемент;
    мишень.classList.remove('sdv17__field-flash');
    void мишень.offsetWidth;
    мишень.classList.add('sdv17__field-flash');
    try { мишень.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    try { элемент.focus({ preventScroll: true }); } catch (e) {}
  }

  /* Ждём родной ответ Tilda: либо окно «спасибо», либо ошибка. */
  function ждатьОтвета(rec) {
    return new Promise(function (resolve) {
      var успех = rec.querySelector('.js-successbox');
      var ошибка = rec.querySelector('.t-form__errorbox-wrapper');
      var начало = Date.now();
      var таймер = setInterval(function () {
        var успехВиден = успех && успех.offsetParent !== null
          && window.getComputedStyle(успех).display !== 'none';
        var ошибкаВидна = ошибка && ошибка.offsetParent !== null
          && window.getComputedStyle(ошибка).display !== 'none';
        if (успехВиден) { clearInterval(таймер); resolve('успех'); return; }
        if (ошибкаВидна) { clearInterval(таймер); resolve('ошибка'); return; }
        if (Date.now() - начало > НАСТРОЙКИ.ждатьОтвета) { clearInterval(таймер); resolve('молчание'); }
      }, 200);
    });
  }

  /* Карточка подарка нажата: сначала проверяем форму, потом отправляем
     родную заявку, и только после подтверждения — анимация и новый остаток. */
  function забратьПодарок(подпись, место) {
    if (очищено) {
      сказать('Подарки этой акции закончились — оставьте номер, расскажем, что есть сейчас.');
      return;
    }
    if (отправляется) { сказать('Секунду, отправляем заявку.'); return; }

    var п = поля();
    var проверка = проверитьФорму(п);
    if (!проверка.ок) {
      сказать(проверка.текст);
      подсветить(проверка.поле);
      return;
    }
    if (!п.кнопка) { сказать('Отправка сейчас недоступна, позвоните нам: +7 495 795-69-57'); return; }

    отправляется = true;
    сказать('Отправляем заявку…', 4000);

    var готово = ждатьОтвета(п.rec);
    п.кнопка.click();

    готово.then(function (итог) {
      отправляется = false;
      if (итог === 'успех') {
        /* Заявка подтверждена сервером — только теперь двигаем остаток. */
        if (НАСТРОЙКИ.адресОстатка) обновитьОстаток();
        else применитьОстаток(Math.max(0, остаток - 1), 'заявка');
        сказать('Готово! Подарок «' + подпись + '» ждёт вас — свяжемся в ближайшее время.', 5000);
        выдать(место);
      } else if (итог === 'ошибка') {
        сказать('Не получилось отправить. Проверьте поля и попробуйте ещё раз.', 4000);
      } else {
        сказать('Ответ задерживается. Если не перезвоним — наберите нас: +7 495 795-69-57', 5000);
      }
    });
  }

  /* ------------------------------------------------------ реальный остаток сети */
  var таймерОпроса = null;

  function запроситьОстаток() {
    if (!НАСТРОЙКИ.адресОстатка) return Promise.resolve(null);
    return fetch(НАСТРОЙКИ.адресОстатка, { credentials: 'omit', cache: 'no-store' })
      .then(function (ответ) {
        if (!ответ.ok) throw new Error('ответ ' + ответ.status);
        return ответ.json();
      })
      .then(function (данные) {
        var значение = typeof данные === 'number' ? данные
          : данные && typeof данные.remaining === 'number' ? данные.remaining : null;
        if (!Number.isInteger(значение)) return null;
        return значение;
      })
      .catch(function () { return null; });
  }

  function обновитьОстаток() {
    return запроситьОстаток().then(function (значение) {
      if (значение === null) return false;
      return применитьОстаток(значение, 'сервер');
    });
  }

  function планироватьОпрос() {
    clearTimeout(таймерОпроса);
    if (!НАСТРОЙКИ.адресОстатка) return;
    var пауза = НАСТРОЙКИ.опросОт
      + Math.random() * (НАСТРОЙКИ.опросДо - НАСТРОЙКИ.опросОт);
    таймерОпрос = setTimeout(function () {
      if (document.hidden) { планироватьОпрос(); return; }
      обновитьОстаток().then(планироватьОпрос);
    }, пауза);
  }

  /* ------------------------------------------------------------------ запуск */
  function перенестиФорму() {
    var rec = найтиФорму();
    var слот = КОРЕНЬ.querySelector('[data-role="form-slot"]');
    if (!rec || !слот) return;
    /* Форму не копируем и не пересобираем: переносим тот же узел, поэтому
       маска, проверки, отправка и аналитика Tilda остаются рабочими. */
    слот.innerHTML = '';
    слот.appendChild(rec);
    rec.classList.add('sdv17-form-embedded');

    /* В утверждённом макете отдельной кнопки отправки нет — отправляет
       карточка подарка. Правила Тильды для этой кнопки сильнее обычных
       селекторов, поэтому гасим её на месте, как это делает сам сайт. */
    ['.t-form__submit', '.t-submit'].forEach(function (селектор) {
      var узел = rec.querySelector(селектор);
      if (узел) узел.style.setProperty('display', 'none', 'important');
    });

    /* Поля Тильды приходят со своими встроенными подложкой и рамкой. На макете
       рамка и подпись уже нарисованы, поэтому гасим их на месте: правила
       самого конструктора сильнее любых наших селекторов. */
    Array.prototype.forEach.call(rec.querySelectorAll('.t-input'), function (поле) {
      поле.style.setProperty('background', 'transparent', 'important');
      поле.style.setProperty('border', '0', 'important');
      поле.style.setProperty('border-radius', '999px', 'important');
      поле.style.setProperty('color', '#f4f0ea', 'important');
      поле.style.setProperty('box-shadow', 'none', 'important');
      поле.style.setProperty('font-size', '2.9cqw', 'important');
      поле.addEventListener('input', function () {
        поле.style.setProperty('background',
          поле.value.trim() ? '#202020' : 'transparent', 'important');
      });
    });
  }

  function подключитьКнопки() {
    var карта = [
      ['[data-role="gift-1"]', 'Три персональные тренировки', 0],
      ['[data-role="gift-2"]', 'Скидка до 40%', 1],
      ['[data-role="gift-3"]', 'Сертификат на 5 000 рублей', 2]
    ];
    карта.forEach(function (пункт) {
      var кнопка = КОРЕНЬ.querySelector(пункт[0]);
      if (!кнопка) return;
      кнопка.addEventListener('click', function () {
        забратьПодарок(пункт[1], пункт[2]);
      });
    });

    var мешок = КОРЕНЬ.querySelector('[data-role="bag-button"]');
    if (мешок) {
      мешок.addEventListener('click', function () {
        var п = поля();
        var проверка = проверитьФорму(п);
        if (!проверка.ок) {
          сказать('Сначала заполните форму — и подарок выйдет из мешка.');
          подсветить(проверка.поле);
          return;
        }
        забратьПодарок('подарок из мешка', null);
      });
    }

    var дальше = КОРЕНЬ.querySelector('[data-role="next"]');
    if (дальше) {
      дальше.addEventListener('click', function () {
        var следующий = document.getElementById('rec2478328741');
        if (следующий) {
          try { следующий.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
          catch (e) { следующий.scrollIntoView(); }
        }
      });
    }

    var меню = КОРЕНЬ.querySelector('[data-role="menu"]');
    if (меню) {
      меню.addEventListener('click', function () {
        var бургер = document.querySelector('#sndw2-nav .sndw2-nav-burger');
        if (бургер) { бургер.click(); return; }
        var якорь = document.getElementById('sndw2-nav');
        if (якорь) { try { якорь.scrollIntoView({ behavior: 'smooth' }); } catch (e) {} }
      });
    }

    var maxКнопка = КОРЕНЬ.querySelector('[data-role="max"]');
    if (maxКнопка && !ССЫЛКИ.max) {
      /* Адрес MAX не подтверждён — не выдумываем его и не ведём в пустоту. */
      maxКнопка.addEventListener('click', function (е) {
        е.preventDefault();
        сказать('MAX скоро подключим. Напишите нам в Telegram — ответим сразу.');
      });
    }
  }

  function следитьЗаВидимостью() {
    var шапка = document.getElementById('sndw2-nav');
    if (typeof IntersectionObserver === 'undefined') {
      if (шапка) шапка.classList.add('sdv17-nav-yield');
      return;
    }
    var наблюдатель = new IntersectionObserver(function (записи) {
      var виден = записи[0].isIntersecting;
      КОРЕНЬ.setAttribute('data-visible', виден ? 'true' : 'false');
      /* Пока первый экран на виду, шапка сайта не спорит с шапкой макета. */
      if (шапка) {
        if (виден) шапка.classList.add('sdv17-nav-yield');
        else шапка.classList.remove('sdv17-nav-yield');
      }
      /* Возвращение к первому экрану — повод перечитать настоящий остаток. */
      if (виден && НАСТРОЙКИ.адресОстатка) обновитьОстаток();
    }, { threshold: 0.35 });
    наблюдатель.observe(КОРЕНЬ);
  }

  function старт() {
    перенестиФорму();
    подключитьКнопки();
    показатьОстаток();
    следитьЗаВидимостью();
    графикаГотова.then(function () {
      if (область) область.style.display = 'block';
      кадр(0, -1, null, остаток);
      планироватьОпрос();
      if (НАСТРОЙКИ.адресОстатка) обновитьОстаток();
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && НАСТРОЙКИ.адресОстатка) обновитьОстаток();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', старт);
  } else {
    старт();
  }

  /* ------------------------------------------------------ внешнее управление */
  window.SandowSanta = {
    config: НАСТРОЙКИ,
    /* Настоящий остаток с сервера. Ничего не придумывает: принимает только
       целое неотрицательное число, повторные и устаревшие ответы отбрасывает. */
    setStock: function (значение) { return применитьОстаток(значение, 'сервер'); },
    getStock: function () { return остаток; },
    /* Ручное обновление с сервера (например, после возврата со страницы). */
    refresh: обновитьОстаток,
    /* Анимация «подарок вышел из мешка» без изменения остатка. */
    celebrate: function (место) { return выдать(место); }
  };
})();
