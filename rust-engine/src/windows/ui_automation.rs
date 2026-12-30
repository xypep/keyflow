use crate::process::{ps_escape, CommandRunner};
use std::process::Command;

/// Click a UI element (button, checkbox, etc.) by name using PowerShell + UI Automation.
pub fn click_ui_element(
    element_name: &str,
    element_type: &str,
    app_name: &str,
) -> Result<(), String> {
    if element_name.is_empty() {
        return Err("Element name is required".into());
    }

    // Use PowerShell with UIAutomationClient COM to find and invoke the element
    let ps_script = format!(
        r#"
$appName = '{app_name}'
$elementName = '{element_name}'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$automation = [System.Windows.Automation.AutomationElement]

# Find the target window
$root = $automation::RootElement
$targetWindow = $null

if ("$appName" -ne "") {{
    $condition = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, "$appName"
    )
    $targetWindow = $root.FindFirst([System.Windows.Automation.TreeScope]::Children, $condition)
    if ($targetWindow -eq $null) {{
        # Try partial match on window name
        $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children,
            [System.Windows.Automation.Condition]::TrueCondition)
        foreach ($w in $windows) {{
            if ($w.Current.Name -like "*$appName*") {{
                $targetWindow = $w
                break
            }}
        }}
    }}
}} else {{
    # Use the foreground window
    $hwnd = (Get-Process | Where-Object {{ $_.MainWindowHandle -ne 0 }} |
        Sort-Object -Property @{{Expression={{
            Add-Type -MemberDefinition '
                [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
            ' -Name 'Win32' -Namespace 'Temp' -PassThru -ErrorAction SilentlyContinue
            [Temp.Win32]::GetForegroundWindow()
        }}}} | Select-Object -First 1).MainWindowHandle
    $targetWindow = $automation::FromHandle($hwnd)
}}

if ($targetWindow -eq $null) {{
    $targetWindow = $root
}}

# Find the element by name
$nameCondition = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::NameProperty, "$elementName"
)

$element = $targetWindow.FindFirst(
    [System.Windows.Automation.TreeScope]::Descendants,
    $nameCondition
)

if ($element -eq $null) {{
    Write-Error "Element '$elementName' not found"
    exit 1
}}

# Try to invoke it
$invokePattern = $element.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern) -as [System.Windows.Automation.InvokePattern]
if ($invokePattern -ne $null) {{
    $invokePattern.Invoke()
    Write-Output "Invoked element '$elementName'"
}} else {{
    # Fallback: try Toggle pattern (for checkboxes)
    $togglePattern = $element.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern) -as [System.Windows.Automation.TogglePattern]
    if ($togglePattern -ne $null) {{
        $togglePattern.Toggle()
        Write-Output "Toggled element '$elementName'"
    }} else {{
        Write-Error "Element '$elementName' does not support Invoke or Toggle pattern"
        exit 1
    }}
}}
"#,
        app_name = ps_escape(app_name),
        element_name = ps_escape(element_name),
    );

    let output = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy", "Bypass",
            "-Command",
            &ps_script,
        ])
        .output_cancellable()
        .map_err(|e| format!("UI Automation PowerShell failed: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("UI Automation error: {}", stderr.trim()));
    }

    Ok(())
}

/// Select a menu item by path (e.g., "File > Save As") using UI Automation.
pub fn select_menu_item(
    menu_path: &str,
    app_name: &str,
) -> Result<(), String> {
    if menu_path.is_empty() {
        return Err("Menu path is required".into());
    }

    // Split menu path by ">" separator
    let parts: Vec<&str> = menu_path.split('>').map(|s| s.trim()).collect();
    if parts.is_empty() {
        return Err("Empty menu path".into());
    }

    // Build a PowerShell array of menu item names
    let items_array = parts
        .iter()
        .map(|p| format!("'{}'", ps_escape(p)))
        .collect::<Vec<_>>()
        .join(",");

    let ps_script = format!(
        r#"
$appName = '{app_name}'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$automation = [System.Windows.Automation.AutomationElement]
$root = $automation::RootElement

# Find target window
$targetWindow = $null
if ("$appName" -ne "") {{
    $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children,
        [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($w in $windows) {{
        if ($w.Current.Name -like "*$appName*") {{
            $targetWindow = $w
            break
        }}
    }}
}}

if ($targetWindow -eq $null) {{
    Write-Error "Window '$appName' not found"
    exit 1
}}

$menuItems = @({items_array})
$current = $targetWindow

foreach ($itemName in $menuItems) {{
    $nameCondition = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::NameProperty, $itemName
    )

    $menuItem = $current.FindFirst(
        [System.Windows.Automation.TreeScope]::Descendants,
        $nameCondition
    )

    if ($menuItem -eq $null) {{
        Write-Error "Menu item '$itemName' not found"
        exit 1
    }}

    # Expand or invoke
    $expandPattern = $menuItem.GetCurrentPattern(
        [System.Windows.Automation.ExpandCollapsePattern]::Pattern
    ) -as [System.Windows.Automation.ExpandCollapsePattern]

    if ($expandPattern -ne $null) {{
        $expandPattern.Expand()
        Start-Sleep -Milliseconds 200
        $current = $menuItem
    }} else {{
        $invokePattern = $menuItem.GetCurrentPattern(
            [System.Windows.Automation.InvokePattern]::Pattern
        ) -as [System.Windows.Automation.InvokePattern]

        if ($invokePattern -ne $null) {{
            $invokePattern.Invoke()
        }} else {{
            Write-Error "Menu item '$itemName' cannot be invoked"
            exit 1
        }}
    }}
}}

Write-Output 'Selected menu: {menu_path}'
"#,
        app_name = ps_escape(app_name),
        items_array = items_array,
        menu_path = ps_escape(menu_path),
    );

    let output = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy", "Bypass",
            "-Command",
            &ps_script,
        ])
        .output_cancellable()
        .map_err(|e| format!("Menu selection PowerShell failed: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Menu selection error: {}", stderr.trim()));
    }

    Ok(())
}
