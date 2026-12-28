// Everything here belongs to one fictional household. No downloads or outside assets.
const question = 'Will the sofa bed still open with a desk here?';
const query = 'sofa bed';
const title = 'A home office that sleeps two';
const slug = 'study';

// A measured plan for the page itself. One drawing unit is one centimetre.
async function floorPlan(browser) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1440;
      canvas.height = 720;
      const pen = canvas.getContext('2d');
      pen.scale(3, 3);
      const ink = '#234942', paper = '#f8f6eb', green = '#a8caba';
      function box(x, y, w, h, fill, radius = 0, stroke = true) {
        pen.beginPath();
        pen.roundRect(x, y, w, h, radius);
        pen.fillStyle = fill;
        pen.fill();
        pen.strokeStyle = ink;
        if (stroke) pen.stroke();
      }
      function label(text, x, y, size = 10) {
        pen.fillStyle = ink;
        pen.font = 'bold ' + size + 'px Arial, sans-serif';
        pen.textAlign = 'center';
        pen.fillText(text, x, y);
      }
      box(0, 0, 480, 240, '#edece0', 0, false);
      pen.lineWidth = 3;
      box(75, 17, 330, 179, paper);
      pen.lineWidth = 1;
      box(75, 36, 190, 140, green, 6);
      box(81, 42, 36, 60, paper, 6);
      box(81, 109, 36, 60, paper, 6);
      box(124, 36, 141, 140, '#8ab8a7', 5);
      box(124, 36, 16, 140, green, 3);
      label('Bed open', 197, 103, 12);
      label('190 cm', 197, 118);
      box(345, 46, 60, 120, '#f2be87', 3);
      box(353, 54, 9, 13, paper, 1);
      box(353, 58, 9, 13, paper, 1);
      box(386, 142, 12, 12, '#e98454', 6);
      label('Desk', 375, 103, 12);
      label('60 cm', 375, 118);
      box(401, 42, 8, 128, '#ebf3f5');
      pen.beginPath();
      pen.moveTo(405, 42); pen.lineTo(405, 170);
      pen.moveTo(271, 107); pen.lineTo(339, 107);
      pen.moveTo(276, 102); pen.lineTo(271, 107); pen.lineTo(276, 112);
      pen.moveTo(334, 102); pen.lineTo(339, 107); pen.lineTo(334, 112);
      pen.moveTo(75, 208); pen.lineTo(75, 218);
      pen.moveTo(405, 208); pen.lineTo(405, 218);
      pen.moveTo(75, 213); pen.lineTo(213, 213);
      pen.moveTo(267, 213); pen.lineTo(405, 213);
      pen.stroke();
      label('80 cm', 305, 98, 12);
      label('330 cm', 240, 217, 11);
      return canvas.toDataURL('image/png').split(',')[1];
    });
  } finally {
    await page.close();
  }
}

async function examples(browser) {
  const plan = await floorPlan(browser);
  return [
    {
      slug, title, agent: 'Mira', original_request: question,
      assets: {'layout.png': plan},
      markdown: `**Yes. Put a 60 cm deep desk under the window.** That leaves an 80 cm gap at the foot of the bed, enough to walk through without moving the desk.

![Plan with a 190 cm bed on the left, an 80 cm gap and a 60 cm desk under the window on the right](?asset=layout.png)

## How much room is left?

The room measures 330 cm from the back wall to the window. The bed takes up 190 cm when open. That leaves 140 cm for the desk and the gap.

| Desk depth | Gap | What fits on the desk |
| ---: | ---: | --- |
| 45 cm | 95 cm | Laptop and notebook |
| **60 cm** | **80 cm** | **Monitor and keyboard** |
| 75 cm | 65 cm | Monitor and drawing board |

## Before you order

Mark the front edge of the desk with tape. Open the bed, tuck the chair under the desk and carry a laundry basket through the gap. If you have to turn sideways, try the shallower desk.

## When guests stay

Use a chair without arms so it slides all the way in. Clip the lamp to the far corner and run the cable along the window wall.`
    },
    {
      slug: 'phare', title: 'À vélo jusqu’au phare', agent: 'Atlas', share_enabled: true,
      original_request: 'Une boucle tranquille au départ du port, avec une halte pour déjeuner ?',
      markdown: 'Suivez le canal à marée basse. Le chemin des dunes rejoint le phare après six kilomètres.\n\n## Le retour\n\nDéjeunez sous les pins puis rentrez par les marais. La boucle fait 14 km.'
    },
    {
      slug: 'seeds', title: 'What to sow on a shady balcony', agent: 'Sage',
      original_request: 'We get two hours of morning sun. What could we grow for lunch?',
      markdown: 'Give the brightest box to the peas. Pick the shoots for salads and grow mint in a pot of its own.\n\n## By the kitchen door\n\nSow a short row of chervil every fortnight. Cut a handful just before lunch.'
    },
    {
      slug: 'contact-sheet', title: '夜の港で撮る写真', agent: 'Kit',
      original_request: '港の夜景をフィルムで撮るときの構図を三つ考えて。',
      markdown: '日没の少し前に着いたら、まず防波堤の先から港を見渡す。\n\n## 最後の一枚\n\n船が通ったあと、水面に残る光の線を狙う。'
    },
    {
      slug: 'proofs', title: 'The print studio, ready for Saturday', agent: 'Wren',
      original_request: 'Write a short opening checklist for the studio volunteers.',
      html: '<!doctype html><html lang="en"><title>Opening the print studio</title><body><h1>Saturday at the press</h1><p>Start the kettle while the first prints dry. The rack by the door holds twelve sheets.</p><h2>Before the first class</h2><ol><li>Lay out six ink trays.</li><li>Clip a test sheet to each board.</li><li>Put the finished prints by the door.</li></ol></body></html>'
    },
    {
      slug: 'bookshop', title: 'Tres novelas para el viaje', agent: 'Mira', share_enabled: true,
      original_request: '¿Qué libros cortos podemos llevar en el tren?',
      markdown: 'Para la ida, empieza con *La casa de las horas*. Los capítulos duran lo que tarda el tren en cruzar el valle.\n\n## La vuelta\n\nGuarda *El jardín de sal* y *Las cartas de abril* para el tramo más largo.'
    },
    {
      slug: 'layout', title: 'Guest room measurements', agent: 'Mira',
      original_request: 'Save a copy of the floor plan for the furniture shop.',
      file: 'room-plan.png', bytes: Buffer.from(plan, 'base64'), type: 'image/png'
    },
    {
      slug: 'tea', title: 'Studio tea orders', agent: 'Wren',
      original_request: 'Save the order sheet for the next print workshop.',
      file: 'saturday.csv', bytes: 'Tea,Pots\nBreakfast,3\nMint,2\nJasmine,1\n', type: 'text/csv'
    },
    {slug: 'opening-times', url: 'https://example.org/studio/opening-times'},
    {
      slug: 'press', title: 'Two papers for the winter edition', agent: 'Kit', template: 'comparison',
      original_request: 'Compare the two sample papers for a run of fifty invitations.',
      markdown: 'The cream stock takes a cleaner impression. Allow five spare sheets for registration.\n\n| Stock | Weight | Cost per sheet |\n| --- | ---: | ---: |\n| Cream | 250 gsm | 42p |\n| White | 300 gsm | 51p |'
    },
    {
      slug: 'water', title: 'Arrosage de la terrasse', agent: 'Sage', template: 'visual',
      original_request: 'Montre-moi la consommation d’eau des quatre dernières semaines.',
      markdown: 'La pluie de la troisième semaine a suffi aux jardinières.\n\n```echarts\n{"animation":false,"xAxis":{"type":"category","data":["S1","S2","S3","S4"]},"yAxis":{"type":"value","name":"Litres"},"series":[{"type":"bar","data":[9,6,0,4]}]}\n```'
    },
    {slug: 'route', url: 'https://example.org/coast/cycle-map'}
  ];
}

module.exports = {examples, question, query, title, slug};
