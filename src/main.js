import './styles.css';
import { getArtifacts } from './artifacts.js';
import { links, nodes } from './rimfrost.js';

const byId = (id) => document.getElementById(id);
const archive = byId('archive');
const dungeon = byId('dungeon');
const connect = byId('connect');
const openNode = byId('open-node');
const status = byId('status');
const artifacts = byId('artifacts');
const canvas = document.querySelector('canvas');
const context = canvas.getContext('2d');
const opened = new Set();
const buttons = new Map();
let current = 'relay';
let artifactRequest = 0;

function isUnlocked(link) {
  return !link.requires || opened.has(link.requires);
}

function canTravel(id) {
  return links.some((link) => isUnlocked(link) && (
    (link.from === current && link.to === id) || (link.to === current && link.from === id)
  ));
}

function drawMap() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = width * scale;
  canvas.height = height * scale;
  context.setTransform(scale, 0, 0, scale, 0, 0);

  const point = (node) => [node.x * width / 100, node.y * height / 100];
  const [relay, archiveNode, vault] = nodes.map(point);
  context.beginPath();
  context.moveTo(...relay);
  context.lineTo(...archiveNode);
  context.lineTo(...vault);
  context.lineTo(width * 0.65, height * 0.83);
  context.lineTo(width * 0.31, height * 0.85);
  context.closePath();
  context.fillStyle = '#172b37';
  context.fill();
  context.strokeStyle = '#355367';
  context.stroke();

  for (const link of links) {
    const unlocked = isUnlocked(link);
    const from = nodes.find((node) => node.id === link.from);
    const to = nodes.find((node) => node.id === link.to);
    context.beginPath();
    context.moveTo(...point(from));
    context.lineTo(...point(to));
    context.setLineDash(unlocked ? [] : [5, 6]);
    context.strokeStyle = unlocked ? '#8cebd9' : '#688492';
    context.lineWidth = unlocked ? 2 : 1;
    context.stroke();
  }
}

function renderMap() {
  for (const node of nodes) {
    const button = buttons.get(node.id);
    const isCurrent = current === node.id;
    const reachable = canTravel(node.id);
    button.dataset.state = isCurrent ? 'current' : reachable ? 'reachable' : 'locked';
    button.setAttribute('aria-disabled', String(isCurrent || !reachable));
    button.setAttribute('aria-label', [node.title, isCurrent ? 'current node' : reachable ? 'reachable' : 'locked', opened.has(node.id) ? 'opened' : 'unopened'].join(', '));
  }
  drawMap();
}

function showArtifacts() {
  const request = ++artifactRequest;
  artifacts.replaceChildren();
  if (!opened.has(current)) return;

  getArtifacts(current).then((entries) => {
    if (request !== artifactRequest) return;
    for (const entry of entries) {
      const article = document.createElement('article');
      const heading = document.createElement('h3');
      heading.textContent = entry.title;
      article.append(heading);
      if (entry.imageUrl) {
        const image = document.createElement('img');
        image.src = entry.imageUrl;
        image.alt = entry.imageAlt || '';
        article.append(image);
      }
      if (entry.body) {
        const text = document.createElement('p');
        text.textContent = entry.body;
        article.append(text);
      }
      artifacts.append(article);
    }
  }).catch(() => {
    if (request === artifactRequest) status.textContent = 'Could not load artifacts. Reopen this node to retry.';
  });
}

function updateNode(message) {
  const node = nodes.find(({ id }) => id === current);
  byId('node-title').textContent = node.title;
  byId('node-description').textContent = opened.has(current) ? node.description : 'Open this node to read what it contains.';
  openNode.textContent = opened.has(current) ? 'Reopen node' : 'Open node';
  status.textContent = message;
  renderMap();
  showArtifacts();
}

for (const node of nodes) {
  const button = document.createElement('button');
  button.className = 'node';
  button.textContent = node.title;
  button.style.left = `${node.x}%`;
  button.style.top = `${node.y}%`;
  button.addEventListener('click', () => {
    if (node.id === current || !canTravel(node.id)) return;
    current = node.id;
    updateNode(`Arrived at ${node.title}.`);
  });
  buttons.set(node.id, button);
  byId('nodes').append(button);
}

connect.addEventListener('click', () => {
  archive.hidden = true;
  dungeon.hidden = false;
  updateNode('Select a reachable node to travel, or open the current node.');
  byId('dungeon-title').focus();
});

byId('disconnect').addEventListener('click', () => {
  artifactRequest += 1;
  opened.clear();
  current = 'relay';
  dungeon.hidden = true;
  archive.hidden = false;
  connect.focus();
});

openNode.addEventListener('click', () => {
  const unlocksVault = current === 'relay' && !opened.has('relay');
  opened.add(current);
  updateNode(unlocksVault ? 'Vault route restored.' : 'Node opened.');
});

new ResizeObserver(drawMap).observe(canvas);
