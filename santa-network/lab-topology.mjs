// NetworkLab accepts a whole graph in a single versioned write. Each physical
// link reserves two private addresses, even when one end is a bridge port.
function wire(graph, edges) {
  const hosts = new Set();
  for (const [i, { id, source, target }] of edges.entries()) {
    const endpoint = (node, offset) => {
      if (graph.apis[node] || graph.children[node]) {
        if (hosts.has(node))
          throw new Error("実習ではサンタと家の回線は各1本です。直結した家をルーターにつなぎ替えてください。");
        hosts.add(node);
      }
      const address = `10.80.${Math.floor(i / 64)}.${(i % 64) * 4 + offset}`;
      return { node, name: "eth" + i, address };
    };
    graph.links["link-" + id] = {
      a: endpoint(source, 1),
      b: endpoint(target, 2),
      prefixLength: 30,
    };
  }
  return graph;
}

/** @param {{id: string, source: string, target: string}[]} routes */
export function mapTopology(routes) {
  return wire({
    apis: { factory: { listenPort: 8080 } },
    routers: { hub: { ipv4Forwarding: true } },
    children: {
      red: { target: "factory", wish: "赤のプレゼント" },
      green: { target: "factory", wish: "緑のプレゼント" },
    },
    links: {},
  }, routes);
}

export function networkTopology(game) {
  const { nodes, links } = game.s;
  if (nodes.length > 64 || links.length > 128)
    throw new Error("実習に送れるのは設備と家を合わせて64台、回線は128本までです。");

  const graph = { children: {}, routers: {}, apis: {}, links: {} };
  const key = (n) => n.kind + "-" + n.id;
  const peers = (n) => game.neighbors(n).map((e) => game.nodes.get(e.a === n.id ? e.b : e.a));
  // A lab splitter accepts homes, but no home router. Keep both ends of
  // that optical segment as transparent bridges, including sibling drops.
  const bridged = new Set();
  for (const onu of nodes.filter((n) => n.kind === "onu")) {
    if (peers(onu).some((n) => n.kind === "router")) bridged.add(onu);
  }
  for (const olt of nodes.filter((n) => n.kind === "olt")) {
    const neighbors = peers(olt);
    if (neighbors.some((n) => bridged.has(n) || !["isp", "onu"].includes(n.kind))) {
      bridged.add(olt);
      for (const n of neighbors) if (n.kind === "onu") bridged.add(n);
    }
  }
  for (const node of nodes) {
    const id = key(node);
    if (node.kind === "santa") {
      graph.apis[id] = { listenPort: 8080 };
    } else if (node.kind === "router" || node.kind === "border") {
      graph.routers[id] = { ipv4Forwarding: true };
    } else if (node.kind === "home") {
      const dst = game.route(node)?.dst;
      const santa = game.nodes.get(dst) ??
        nodes.find((n) => n.kind === "santa" && n.job === node.job && !n.nextJob);
      // The controller waits if the requested specialist doesn't exist yet.
      graph.children[id] = {
        target: santa ? key(santa) : "pending-" + node.job,
        wish: node.job === "toy" ? "おもちゃ" : "ゲーム機",
      };
    } else {
      const equipment = (graph.equipment ??= {});
      if (node.kind === "relay" || bridged.has(node)) equipment[id] = "switch";
      else equipment[id] = node.kind === "onu" ? "splitter" : node.kind;
    }
  }
  return wire(graph, links.map(({ id, a, b }) => ({
    id, source: key(game.nodes.get(a)), target: key(game.nodes.get(b)),
  })));
}
