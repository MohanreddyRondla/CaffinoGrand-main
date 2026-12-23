package in.caffinogrand.api;

import org.springframework.boot.SpringApplication;

public class TestCaffinoApiApplication {

	public static void main(String[] args) {
		SpringApplication.from(CaffinoApiApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
