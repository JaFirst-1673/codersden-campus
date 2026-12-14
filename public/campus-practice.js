const sampleForm = document.querySelector('#sample-form');

sampleForm.addEventListener('submit', event => {
  event.preventDefault();
  const input = sampleForm.elements.numbers.value.trim();
  const result = document.querySelector('#sample-result');
  const tokens = input.split(/\s+/);

  if (tokens.length < 2 || tokens.some(token => !/^[+-]?\d+$/.test(token))) {
    result.textContent = 'Nhập ít nhất hai số nguyên, cách nhau bằng dấu cách.';
    return;
  }

  const numbers = tokens.map(token => BigInt(token));
  const [first, second] = numbers;
  let largest = first >= second ? first : second;
  let runnerUp = first >= second ? second : first;
  for (const number of numbers.slice(2)) {
    if (number >= largest) {
      runnerUp = largest;
      largest = number;
    } else if (number > runnerUp) {
      runnerUp = number;
    }
  }
  result.textContent = `Kết quả · ${largest + runnerUp}`;
});
