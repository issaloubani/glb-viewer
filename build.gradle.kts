import com.github.gradle.node.npm.task.NpmTask
import org.jetbrains.changelog.markdownToHTML
import org.jetbrains.intellij.platform.gradle.TestFrameworkType
import org.jetbrains.intellij.platform.gradle.tasks.PrepareSandboxTask
import org.jetbrains.kotlin.gradle.dsl.KotlinVersion

plugins {
    id("org.jetbrains.kotlin.jvm")
    id("org.jetbrains.intellij.platform")
    id("org.jetbrains.changelog")
    id("com.github.node-gradle.node")
}

dependencies {
    testImplementation("junit:junit:4.13.2")

    // IntelliJ Platform Gradle Plugin Dependencies Extension - read more: https://plugins.jetbrains.com/docs/intellij/tools-intellij-platform-gradle-plugin-dependencies-extension.html
    intellijPlatform {
        intellijIdeaCommunity("2024.2.6")
        bundledPlugin("org.jetbrains.plugins.textmate") // optional at runtime, see glbviewer-textmate.xml
        testFramework(TestFrameworkType.Platform)
    }
}

kotlin {
    compilerOptions {
        // 2024.2 ships Kotlin stdlib 1.9.24 and we don't bundle our own -> https://plugins.jetbrains.com/docs/intellij/using-kotlin.html
        apiVersion = KotlinVersion.KOTLIN_1_9
    }
}

// sinceBuild defaults to the target platform's major build (242); untilBuild is left unset, so no upper bound.
// Signing and publishing read CERTIFICATE_CHAIN, PRIVATE_KEY, PRIVATE_KEY_PASSWORD and PUBLISH_TOKEN by default.
// changeNotes come from CHANGELOG.md through the Gradle Changelog Plugin conventions.
intellijPlatform {
    // Kotlin-only, no GUI Designer forms: nothing to instrument. Ant's javac2 also fails on Microsoft OpenJDK ("<java.home>\Packages does not exist").
    instrumentCode = false

    pluginConfiguration {
        // Extract the <!-- Plugin description --> section from README.md and provide for the plugin's manifest
        description = providers.fileContents(layout.projectDirectory.file("README.md")).asText.map {
            val start = "<!-- Plugin description -->"
            val end = "<!-- Plugin description end -->"

            with(it.lines()) {
                if (!containsAll(listOf(start, end))) {
                    throw GradleException("Plugin description section not found in README.md:\n$start ... $end")
                }
                subList(indexOf(start) + 1, indexOf(end)).joinToString("\n").let(::markdownToHTML)
            }
        }
    }
}

changelog {
    // Release tags have no "v" (build.yml creates them from the bare version), so changelog links must match.
    versionPrefix = ""
}

// Viewer (Vite + TypeScript) in viewer/, built with the Node and npm found on PATH
node {
    nodeProjectDir = layout.projectDirectory.dir("viewer")
    npmInstallCommand = "ci"
    // Track only node_modules/.package-lock.json, so Vite's cache in node_modules doesn't re-trigger npm ci
    fastNpmInstall = true
}

tasks {
    val buildViewer = register<NpmTask>("buildViewer") {
        description = "Builds the three.js viewer into viewer/dist."
        dependsOn(npmInstall)
        args = listOf("run", "build")
        inputs.files(fileTree("viewer") { exclude("node_modules", "dist") }).withPropertyName("viewerSources").withPathSensitivity(PathSensitivity.RELATIVE)
        outputs.dir("viewer/dist")
        outputs.cacheIf { true }
    }

    processResources {
        from(buildViewer) {
            into("viewer")
        }
    }

    // TextMate reads bundles from disk, so the OBJ/MTL bundle ships as a folder in the plugin, next to lib/.
    // Every sandbox task, not only prepareSandbox: runIde and the tests use their own (prepareSandbox_runIde, ...).
    withType<PrepareSandboxTask>().configureEach {
        from(layout.projectDirectory.dir("src/main/textmate")) {
            into(pluginName.map { "$it/textmate" })
        }
    }
}
