fn main() {
    let root = memspine_lib::vault::resolve_vault_root();
    if let Err(e) = memspine_lib::vault::ensure_vault(&root) {
        eprintln!("ensure_vault: {e}");
        std::process::exit(1);
    }
    match memspine_lib::vault::rebuild_graph(&root) {
        Ok(g) => {
            println!(
                "Rebuilt {} nodes, {} edges → {}",
                g.nodes.len(),
                g.edges.len(),
                root.join("graph.json").display()
            );
        }
        Err(e) => {
            eprintln!("rebuild_graph: {e}");
            std::process::exit(1);
        }
    }
}
