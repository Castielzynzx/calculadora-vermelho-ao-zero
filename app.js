(function () {
  'use strict';

  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  var form = document.getElementById('debt-form');
  var debtList = document.getElementById('debt-list');
  var addDebtBtn = document.getElementById('add-debt');
  var rendaInput = document.getElementById('renda');
  var pagamentoInput = document.getElementById('pagamento');
  var suggestionBtn = document.getElementById('sugestao-30');
  var suggestionText = document.getElementById('sugestao-txt');
  var errorBox = document.getElementById('form-error');
  var resultSection = document.getElementById('result');
  var headlineEl = document.getElementById('res-headline');
  var durationEl = document.getElementById('res-duration');
  var dateEl = document.getElementById('res-date');
  var totalLabelEl = document.getElementById('stat-total-label');
  var interestLabelEl = document.getElementById('stat-interest-label');
  var totalEl = document.getElementById('res-total');
  var interestEl = document.getElementById('res-interest');
  var noteEl = document.getElementById('res-note');
  var diagnosisEl = document.getElementById('res-diagnosis');
  var alertsEl = document.getElementById('res-alerts');
  var chartEl = document.getElementById('chart');
  var chartSummary = document.getElementById('chart-summary');
  var segButtons = Array.prototype.slice.call(document.querySelectorAll('.seg'));
  var negMonthsEl = document.getElementById('neg-months');
  var negSavingEl = document.getElementById('neg-saving');
  var negNoteEl = document.getElementById('neg-note');

  var state = { renda: 0, payment: 0, debts: [], base: null };
  var rowSeq = 0;

  /* ---------- Leitura dos números ---------- */

  function parseNumber(raw) {
    if (raw === null || raw === undefined) return NaN;
    var s = String(raw).replace(/[^\d.,-]/g, '');
    if (!s || !/\d/.test(s)) return NaN;
    if (s.indexOf(',') !== -1) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    }
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function moneyInput(value) {
    return value.toFixed(2).replace('.', ',');
  }

  function formatDuration(months) {
    var years = Math.floor(months / 12);
    var rest = months % 12;
    var parts = [];
    if (years) parts.push(years === 1 ? '1 ano' : years + ' anos');
    if (rest) parts.push(rest === 1 ? '1 mês' : rest + ' meses');
    return parts.length ? parts.join(' e ') : 'menos de 1 mês';
  }

  function monthCount(n) {
    return n + (n === 1 ? ' mês' : ' meses');
  }

  function futureDate(months) {
    var now = new Date();
    var target = new Date(now.getFullYear(), now.getMonth() + months, 1);
    return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(target);
  }

  function shortMoney(value) {
    if (value >= 1e9) return 'R$ ' + (value / 1e9).toFixed(value >= 1e10 ? 0 : 1).replace('.', ',') + ' bi';
    if (value >= 1e6) return 'R$ ' + (value / 1e6).toFixed(value >= 1e7 ? 0 : 1).replace('.', ',') + ' mi';
    if (value >= 1000) {
      var k = value / 1000;
      var shown = k >= 10 || Number.isInteger(k) ? Math.round(k) : k.toFixed(1).replace('.', ',');
      return 'R$ ' + shown + ' mil';
    }
    return 'R$ ' + Math.round(value);
  }

  /* ---------- Simulação ---------- */

  function simulate(debts, payment) {
    var items = debts.map(function (d) {
      return { name: d.name, balance: d.balance, rate: d.rate };
    });
    var initialTotal = items.reduce(function (sum, d) { return sum + d.balance; }, 0);
    var history = [{ month: 0, balance: initialTotal }];
    var totalInterest = 0;
    var totalPaid = 0;
    var firstMonthInterest = null;
    var month = 0;
    var paidOff = false;
    var limit = 600;

    while (items.length && month < limit) {
      month += 1;

      var interestSum = 0;
      items.forEach(function (d) {
        d.interest = d.balance * d.rate;
        d.balance += d.interest;
        interestSum += d.interest;
      });
      if (firstMonthInterest === null) firstMonthInterest = interestSum;
      totalInterest += interestSum;

      // Sem cobrir os juros do primeiro mês, a dívida cresce: projeta só 1 ano.
      if (month === 1 && payment <= interestSum + 0.005) limit = Math.min(limit, 12);

      items.sort(function (a, b) { return a.balance - b.balance; });
      var pool = payment;

      // 1) cobre os juros de todas as dívidas (o mínimo para não crescer)
      for (var i = 0; i < items.length && pool > 0.0001; i++) {
        var due = Math.min(items[i].interest, items[i].balance);
        var pay = Math.min(due, pool);
        items[i].balance -= pay;
        pool -= pay;
        totalPaid += pay;
      }

      // 2) o excedente abate a dívida de menor saldo
      for (var j = 0; j < items.length && pool > 0.0001; j++) {
        var extra = Math.min(items[j].balance, pool);
        items[j].balance -= extra;
        pool -= extra;
        totalPaid += extra;
      }

      items = items.filter(function (d) { return d.balance > 0.005; });
      var remaining = items.reduce(function (sum, d) { return sum + d.balance; }, 0);
      history.push({ month: month, balance: remaining });

      if (!items.length) {
        paidOff = true;
        break;
      }

      // Dívida que não diminui: encerra para não distorcer a projeção.
      if (month === 120 && remaining >= initialTotal) break;
    }

    return {
      paidOff: paidOff,
      months: paidOff ? month : null,
      history: history,
      initialTotal: initialTotal,
      totalPaid: totalPaid,
      totalInterest: totalInterest,
      firstMonthInterest: firstMonthInterest || 0,
      remaining: items.reduce(function (sum, d) { return sum + d.balance; }, 0)
    };
  }

  /* ---------- Diagnóstico e avisos ---------- */

  function buildDiagnosis(base, payment, renda) {
    if (!base.paidOff) {
      return 'Com esse valor mensal, o pagamento não cobre os juros e o saldo não diminui. Antes de qualquer estratégia, é preciso renegociar as taxas ou liberar mais caixa no orçamento.';
    }

    var parts = [];
    if (base.months <= 12) {
      parts.push('Na simulação, você zera as dívidas em menos de um ano mantendo esse valor mensal.');
    } else if (base.months <= 36) {
      parts.push('Na simulação, você sai do vermelho em ' + formatDuration(base.months) + ' pagando o mesmo valor todo mês.');
    } else if (base.months <= 60) {
      parts.push('Na simulação, a saída leva ' + formatDuration(base.months) + '. O valor mensal está fazendo efeito, mas o prazo já pede atenção.');
    } else {
      parts.push('Na simulação, a saída leva ' + formatDuration(base.months) + ': o valor mensal cobre os juros, mas sobra pouco para abater o saldo.');
    }

    var share = base.totalPaid > 0 ? Math.round((base.totalInterest / base.totalPaid) * 100) : 0;
    if (share >= 40) {
      parts.push('Cerca de ' + share + '% de tudo o que você pagar vai para juros.');
    } else {
      parts.push('Os juros ficam em ' + share + '% do total pago.');
    }

    if (renda > 0 && payment / renda > 0.5) {
      parts.push('O valor mensal compromete mais da metade da renda — vale checar se ele é sustentável mês a mês.');
    }

    return parts.join(' ');
  }

  function renderAlerts(base, payment, renda) {
    var items = [];

    if (base.firstMonthInterest > 0 && payment <= base.firstMonthInterest + 0.005) {
      items.push({
        tone: 'critical',
        text: 'Nesse ritmo a dívida cresce. Você precisa de pelo menos ' + brl.format(base.firstMonthInterest) + ' por mês só para não aumentar.'
      });
    } else if (!base.paidOff) {
      items.push({
        tone: 'critical',
        text: 'Nesse ritmo o saldo não zera dentro da projeção. Aumente o valor mensal ou renegocie os juros antes de começar.'
      });
    }

    if (base.paidOff && base.months > 60) {
      items.push({
        tone: 'warn',
        text: 'O prazo passa de 5 anos (' + monthCount(base.months) + '). É longo demais: vale tentar negociar os juros ou separar um valor maior por mês.'
      });
    }

    if (renda > 0 && payment > renda) {
      items.push({
        tone: 'warn',
        text: 'O valor mensal é maior do que a renda informada. Revise os números para não comprometer o orçamento.'
      });
    }

    alertsEl.textContent = '';
    items.forEach(function (item) {
      var p = document.createElement('p');
      p.className = 'alert alert--' + item.tone;
      p.textContent = item.text;
      alertsEl.appendChild(p);
    });
  }

  /* ---------- Gráfico ---------- */

  function niceMax(value) {
    if (!isFinite(value) || value <= 0) return 100;
    var exp = Math.pow(10, Math.floor(Math.log10(value)));
    var fraction = value / exp;
    var step = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
    return step * exp;
  }

  function chartSvg(base) {
    var history = base.history;
    var W = 360;
    var H = 200;
    var pad = { top: 16, right: 10, bottom: 26, left: 52 };
    var innerW = W - pad.left - pad.right;
    var innerH = H - pad.top - pad.bottom;
    var maxBalance = 0;
    history.forEach(function (p) { if (p.balance > maxBalance) maxBalance = p.balance; });
    var yMax = niceMax(maxBalance);
    var totalMonths = history[history.length - 1].month || 1;

    function x(month) { return pad.left + (month / totalMonths) * innerW; }
    function y(value) { return pad.top + innerH - (Math.max(0, Math.min(value, yMax)) / yMax) * innerH; }

    var points = history.map(function (p) {
      return x(p.month).toFixed(1) + ',' + y(p.balance).toFixed(1);
    });
    var linePath = 'M' + points.join(' L ');
    var areaPath = linePath + ' L' + x(totalMonths).toFixed(1) + ',' + y(0).toFixed(1) +
      ' L' + pad.left + ',' + y(0).toFixed(1) + ' Z';

    var grid = [yMax, yMax / 2, 0].map(function (value) {
      var gy = y(value);
      return '<line x1="' + pad.left + '" y1="' + gy.toFixed(1) + '" x2="' + (W - pad.right) +
        '" y2="' + gy.toFixed(1) + '" stroke="rgba(243,241,234,0.10)" stroke-width="1"/>' +
        '<text x="' + (pad.left - 8) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end">' +
        shortMoney(value) + '</text>';
    }).join('');

    var xLabels = '<text x="' + pad.left + '" y="' + (H - 8) + '" text-anchor="start">hoje</text>' +
      '<text x="' + (W - pad.right) + '" y="' + (H - 8) + '" text-anchor="end">' + monthCount(totalMonths) + '</text>';

    if (totalMonths >= 8) {
      xLabels += '<text x="' + x(totalMonths / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' +
        Math.round(totalMonths / 2) + '</text>';
    }

    var lastBalance = history[history.length - 1].balance;
    var marker = '<circle cx="' + x(totalMonths).toFixed(1) + '" cy="' + y(lastBalance).toFixed(1) +
      '" r="3.4" fill="#D4A24C"/>';

    var label = base.paidOff
      ? 'Gráfico do saldo devedor caindo de ' + brl.format(base.initialTotal) + ' até zero em ' + monthCount(base.months) + '.'
      : 'Gráfico do saldo devedor ao longo de ' + monthCount(totalMonths) + ', sem zerar.';

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + label + '" preserveAspectRatio="xMidYMid meet">' +
      '<defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#D4A24C" stop-opacity="0.3"/>' +
      '<stop offset="100%" stop-color="#D4A24C" stop-opacity="0.02"/>' +
      '</linearGradient></defs>' +
      grid +
      '<path d="' + areaPath + '" fill="url(#chartFill)"/>' +
      '<path d="' + linePath + '" fill="none" stroke="#D4A24C" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>' +
      marker +
      xLabels +
      '</svg>';
  }

  /* ---------- Renderização do resultado ---------- */

  function renderResult(base) {
    if (base.paidOff) {
      headlineEl.innerHTML = '<p class="result-big"><span>' + base.months + '</span> <span class="unit">' +
        (base.months === 1 ? 'mês' : 'meses') + '</span></p>';
      durationEl.textContent = '≈ ' + formatDuration(base.months);
      dateEl.innerHTML = 'Previsão de saída: <strong>' + futureDate(base.months) + '</strong>';
      totalLabelEl.textContent = 'Total que vai pagar';
      interestLabelEl.textContent = 'Só de juros';
      noteEl.textContent = 'Projeção sem novas compras no cartão e com juros fixos ao mês.';
      totalEl.textContent = brl.format(base.totalPaid);
      interestEl.textContent = brl.format(base.totalInterest);
    } else {
      var projectedMonths = base.history[base.history.length - 1].month;
      headlineEl.innerHTML = '<p class="result-big result-big--alert">A dívida não zera nesse ritmo</p>';
      durationEl.textContent = 'Em ' + formatDuration(projectedMonths) + ', o saldo ainda seria de ' +
        brl.format(base.remaining) + '.';
      dateEl.textContent = '';
      totalLabelEl.textContent = 'Pago até o fim da projeção';
      interestLabelEl.textContent = 'Saldo no fim da projeção';
      noteEl.textContent = 'Projeção de ' + formatDuration(projectedMonths) +
        ' com o mesmo valor mensal e sem compras novas.';
      totalEl.textContent = brl.format(base.totalPaid);
      interestEl.textContent = brl.format(base.remaining);
    }
    diagnosisEl.textContent = buildDiagnosis(base, state.payment, state.renda);
    renderAlerts(base, state.payment, state.renda);

    chartEl.innerHTML = chartSvg(base);
    chartSummary.textContent = base.paidOff
      ? 'De ' + brl.format(base.initialTotal) + ' hoje para zero em ' + futureDate(base.months) + '.'
      : 'De ' + brl.format(base.initialTotal) + ' hoje para ' + brl.format(base.remaining) + ' em ' +
        monthCount(base.history[base.history.length - 1].month) + ', sem zerar.';
  }

  function updateNegotiation(discount) {
    if (!state.base) return;

    var scenario = simulate(state.debts.map(function (d) {
      return { name: d.name, balance: d.balance, rate: d.rate * (1 - discount) };
    }), state.payment);

    negMonthsEl.textContent = scenario.paidOff ? monthCount(scenario.months) : 'Não zera';

    if (discount === 0) {
      negSavingEl.textContent = brl.format(0);
      negNoteEl.textContent = 'Sem redução, os números são os da simulação acima.';
    } else if (scenario.paidOff && state.base.paidOff) {
      negSavingEl.textContent = brl.format(Math.max(0, state.base.totalInterest - scenario.totalInterest));
      negNoteEl.textContent = 'Simulação com juros ' + Math.round(discount * 100) + '% menores em todas as dívidas.';
    } else {
      negSavingEl.textContent = '—';
      negNoteEl.textContent = 'Não é possível comparar: um dos cenários não zera a dívida no período simulado.';
    }
  }

  /* ---------- Linhas de dívida ---------- */

  function renumber() {
    var rows = debtList.querySelectorAll('.debt-row');
    rows.forEach(function (row, index) {
      row.querySelector('.debt-index').textContent = 'Dívida ' + (index + 1);
      row.querySelector('.remove-btn').disabled = rows.length <= 1;
    });
  }

  function addDebtRow(focus) {
    var id = ++rowSeq;
    var row = document.createElement('div');
    row.className = 'debt-row';
    row.innerHTML =
      '<div class="debt-row-head">' +
        '<span class="debt-index"></span>' +
        '<button type="button" class="remove-btn">Remover</button>' +
      '</div>' +
      '<div class="field">' +
        '<label for="debt-name-' + id + '">Nome da dívida</label>' +
        '<div class="input-wrap">' +
          '<input id="debt-name-' + id + '" class="debt-name" type="text" autocomplete="off" placeholder="Cartão Nubank">' +
        '</div>' +
      '</div>' +
      '<div class="debt-grid">' +
        '<div class="field">' +
          '<label for="debt-balance-' + id + '">Saldo devedor</label>' +
          '<div class="input-wrap">' +
            '<span class="affix">R$</span>' +
            '<input id="debt-balance-' + id + '" class="debt-balance" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00">' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label for="debt-rate-' + id + '">Juros ao mês</label>' +
          '<div class="input-wrap">' +
            '<input id="debt-rate-' + id + '" class="debt-rate" type="text" inputmode="decimal" autocomplete="off" placeholder="12">' +
            '<span class="affix">%</span>' +
          '</div>' +
        '</div>' +
      '</div>';

    row.querySelector('.remove-btn').addEventListener('click', function () {
      if (debtList.querySelectorAll('.debt-row').length <= 1) return;
      row.remove();
      renumber();
    });

    debtList.appendChild(row);
    renumber();

    if (focus) row.querySelector('.debt-name').focus();
  }

  function readDebts() {
    var rows = debtList.querySelectorAll('.debt-row');
    var debts = [];
    var errors = [];

    rows.forEach(function (row, index) {
      var name = row.querySelector('.debt-name').value.trim();
      var balanceRaw = row.querySelector('.debt-balance').value.trim();
      var rateRaw = row.querySelector('.debt-rate').value.trim();

      if (!name && !balanceRaw && !rateRaw) return;

      var label = name || 'dívida ' + (index + 1);
      var balance = parseNumber(balanceRaw);
      if (!isFinite(balance) || balance <= 0) {
        errors.push('Informe o saldo devedor da ' + label + '.');
        return;
      }

      var rate = rateRaw === '' ? 12 : parseNumber(rateRaw);
      if (!isFinite(rate) || rate < 0) {
        errors.push('Confira os juros ao mês da ' + label + '.');
        return;
      }

      debts.push({ name: name || 'Dívida ' + (debts.length + 1), balance: balance, rate: rate / 100 });
    });

    return { debts: debts, errors: errors };
  }

  /* ---------- Formulário ---------- */

  function showErrors(messages) {
    errorBox.textContent = '';
    messages.forEach(function (message) {
      var p = document.createElement('p');
      p.textContent = message;
      errorBox.appendChild(p);
    });
    errorBox.hidden = false;
  }

  function hideErrors() {
    errorBox.hidden = true;
    errorBox.textContent = '';
  }

  function updateSuggestion() {
    var renda = parseNumber(rendaInput.value);
    if (isFinite(renda) && renda > 0) {
      suggestionBtn.hidden = false;
      suggestionBtn.textContent = 'Usar 30% da renda (' + brl.format(renda * 0.3) + ')';
      suggestionText.hidden = true;
    } else {
      suggestionBtn.hidden = true;
      suggestionText.hidden = false;
    }
  }

  function calculate() {
    var base = simulate(state.debts, state.payment);
    state.base = base;
    renderResult(base);

    segButtons.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.dataset.discount === '0' ? 'true' : 'false');
    });
    updateNegotiation(0);

    resultSection.hidden = false;
    resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();

    var renda = parseNumber(rendaInput.value);
    var payment = parseNumber(pagamentoInput.value);
    var errors = [];

    if (!isFinite(renda) || renda <= 0) errors.push('Informe sua renda mensal líquida.');
    if (!isFinite(payment) || payment <= 0) errors.push('Informe quanto você consegue pagar por mês.');

    var parsed = readDebts();
    errors = errors.concat(parsed.errors);
    if (!parsed.debts.length && !parsed.errors.length) {
      errors.push('Adicione pelo menos uma dívida com saldo devedor.');
    }

    if (errors.length) {
      showErrors(errors);
      errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    hideErrors();
    state.renda = renda;
    state.payment = payment;
    state.debts = parsed.debts;
    calculate();
  });

  addDebtBtn.addEventListener('click', function () {
    addDebtRow(true);
  });

  rendaInput.addEventListener('input', updateSuggestion);

  suggestionBtn.addEventListener('click', function () {
    var renda = parseNumber(rendaInput.value);
    if (!isFinite(renda) || renda <= 0) return;
    pagamentoInput.value = moneyInput(renda * 0.3);
    pagamentoInput.focus();
  });

  segButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      segButtons.forEach(function (other) {
        other.setAttribute('aria-pressed', other === btn ? 'true' : 'false');
      });
      updateNegotiation(Number(btn.dataset.discount));
    });
  });

  addDebtRow(false);
  addDebtRow(false);
  updateSuggestion();
})();
