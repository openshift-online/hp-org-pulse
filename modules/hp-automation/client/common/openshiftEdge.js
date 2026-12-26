// OpenShift Edge Jira scope from the Solve page's Edge & Ecosystem team
// (client/solve/components/AgentContent.vue), which spreads these lists into its
// own. It lives in client/common/ so other sections can reuse the scope instead of copying it.

// Jira projects owned by OpenShift Edge.
export const OPENSHIFT_EDGE_PROJECTS = ['OCPEDGE', 'USHIFT']

// OCPBUGS components owned by OpenShift Edge, matched by exact name.
export const OPENSHIFT_EDGE_COMPONENTS = [
  'MicroShift', 'Installer / Single Node OpenShift',
  'Two Node Fencing', 'Two Node with Arbiter',
  'Logical Volume Manager Storage',
  'Topology Transitions'
]

// True for an OCPBUGS issue with an exact OpenShift Edge component, whatever its issue type.
// Solve's OpenShift Edge Jira view uses it with the project taken from the row's Jira key.
export function inOpenShiftEdgeComponent(issue) {
  return issue.project === 'OCPBUGS' && (issue.components || []).some(component => OPENSHIFT_EDGE_COMPONENTS.includes(component))
}
